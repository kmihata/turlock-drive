"""Add coffee and gas between two route miles from an Overpass JSON file.

Usage: python3 scripts/add_stops.py osm.json ways.json FROM_RM TO_RM [--write]
ways.json holds the I-5 motorway ways with geometry, used to keep only
southbound exits.
Same rules as the first research pass: coffee within 0.6 mi of the freeway;
gas only where an exit has 3+ stations, or a Costco.
"""
import json, math, re, sys
from collections import defaultdict

src, ways, lo, hi = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
P = json.load(open('data/route.json'))['points']
D = json.load(open('data/stops.json'))

def xy(lat, lon): return lon * 69.05 * math.cos(math.radians(47.2)), lat * 69.05
def project(lat, lon):
    x, y = xy(lat, lon); best = (9e9, 0)
    for a, b in zip(P, P[1:]):
        if b[2] < lo - 3 or a[2] > hi + 3: continue
        (ax, ay), (bx, by) = xy(*a[:2]), xy(*b[:2]); dx, dy = bx - ax, by - ay
        t = max(0, min(1, ((x-ax)*dx + (y-ay)*dy) / (dx*dx + dy*dy or 1)))
        best = min(best, (math.hypot(x-ax-t*dx, y-ay-t*dy), a[2] + t*(b[2]-a[2])))
    return best
def dist(a, b):
    (ax, ay), (bx, by) = xy(*a), xy(*b); return math.hypot(ax-bx, ay-by)

# Nodes on southbound lanes: ways whose direction follows rising route miles.
south = set()
for w in json.load(open(ways))['elements']:
    g = w['geometry']
    if project(g[-1]['lat'], g[-1]['lon'])[1] > project(g[0]['lat'], g[0]['lon'])[1]: south.update(w['nodes'])

# Reviewed by hand: real coffee places close to the freeway. OSM's "cafe" tag
# also covers crepes, bubble tea, delis and bars.
CAFES = {'BigFoot Java', 'Gold Beans Espresso', 'Cutters Point Coffee', 'Gravity Coffee Co.', 'Mocha Stop', 'Lux Perpetua Coffee',
         'Heart & Soul Espresso', "Vic's Espresso and Eats", 'The Coffee Stand', 'Nisqually Express Espresso & Tobacco'}

pts, exits = [], []
for e in json.load(open(src))['elements']:
    t = e.get('tags', {}); c = e.get('center', e)
    if 'lat' not in c: continue
    off, rm = project(c['lat'], c['lon'])
    if t.get('highway') == 'motorway_junction':
        if t.get('ref') and e['id'] in south: exits.append((rm, t['ref'], (c['lat'], c['lon'])))
    elif off <= 0.6 and lo <= rm <= hi: pts.append((t, c['lat'], c['lon'], off, rm))

def base(kind, name, brand, lat, lon, ex, off, rm):
    return dict(kind=kind, name=name, brand=brand, state='WA', lat=round(lat, 5), lon=round(lon, 5), exit=ex,
                rm=round(rm, 2), off=round(off, 2), source='OpenStreetMap 2026-12-22',
                maps=f'https://www.google.com/maps/dir/?api=1&destination={round(lat,5)},{round(lon,5)}&travelmode=driving')
out, gas = [], defaultdict(list)
for t, lat, lon, off, rm in pts:
    # Prefer the exit just before the stop; one just past it means doubling back.
    d, ex = min((rm - m if m <= rm else 2.2 * (m - rm), r) for m, r, _ in exits)
    if d > 2: continue
    ex = re.sub(r'[;,].*', '', ex).replace('122B-A', '122'); brand = t.get('brand', ''); name = t.get('name') or brand
    if t.get('amenity') == 'fuel':
        if t.get('access') not in ('private', 'no'): gas[re.sub(r'[A-Z]+$', '', ex)].append((off, lat, lon, brand or name or '?', rm))
        continue
    if not name: continue
    low = (name + ' ' + brand).lower()
    kind = 'starbucks' if 'starbucks' in low else 'dutch_bros' if 'dutch bros' in low else 'cafe'
    if kind == 'cafe' and name not in CAFES: continue
    s = base(kind, {'starbucks': 'Starbucks', 'dutch_bros': 'Dutch Bros'}.get(kind, name), brand, lat, lon, ex, off, rm)
    if t.get('drive_through') == 'yes': s['dt'] = 'drive-through'
    if t.get('opening_hours'): s['hours'] = t['opening_hours']
    out.append(s)
for ex, g in gas.items():
    costco = any('costco' in b.lower() for *_, b, _ in g)
    if len(g) < 3 and not costco: continue
    g.sort(); off, lat, lon, _, rm = g[0]
    s = base('gas', f'Gas cluster, exit {ex}', ', '.join(sorted({b for *_, b, _ in g})), lat, lon, ex, off, rm)
    s.update(costco=costco, count=len(g)); out.append(s)

have = [(s['kind'], (s['lat'], s['lon'])) for s in D['stops']]
new = [s for s in out if not any(k == s['kind'] and dist(q, (s['lat'], s['lon'])) < 0.05 for k, q in have)]
new.sort(key=lambda s: s['rm'])
for s in new: print(s['rm'], s['exit'], s['kind'], '|', s['name'], '|', s['off'], s.get('dt', ''), s.get('hours', ''), s.get('brand') if s['kind'] == 'gas' else '')
print('southbound exits:', ' '.join(f'{r}@{m:.1f}' for m, r, _ in sorted(exits)))
print(len(new), 'new;', len(out) - len(new), 'already listed;', len(exits), 'exits')
if '--write' in sys.argv:
    D['stops'] = sorted(D['stops'] + new, key=lambda s: s['rm'])
    D['meta']['updated'] = f'2026-12-22: {len(new)} coffee and gas stops added, route miles {lo:g} to {hi:g}'
    json.dump(D, open('data/stops.json', 'w'), indent=1)
