#!/usr/bin/env python3
"""Print live Caltrans, Weather Service and TripCheck status for the drive home.

Read it against ROADCHECK.md. Any line starting with FAILED means that source
was not checked: say so, and never treat it as clear.
"""
import html, json, re, subprocess
from concurrent.futures import ThreadPoolExecutor

ROADS = ['20', '101', '299', '199', '5', '99']
# name: lat, lon
POINTS = {
    'A/B  Williams': (39.15, -122.15),
    'A    CA-20 Clear Lake': (39.02, -122.67),
    'A    US-101 Ukiah-Willits': (39.30, -123.28),
    'A    US-101 Leggett': (39.87, -123.72),
    'A    US-101 Rio Dell': (40.50, -124.10),
    'B    Redding': (40.58, -122.39),
    'B    CA-299 Buckhorn Summit': (40.66, -122.74),
    'B    CA-299 Weaverville': (40.73, -122.94),
    'B    CA-299 Willow Creek': (40.94, -123.63),
    'BOTH US-101 Arcata': (40.87, -124.09),
    'BOTH US-101 Klamath': (41.53, -124.04),
    'BOTH Crescent City': (41.7558, -124.2026),
    'FRI  US-199 summit': (41.97, -123.72),
    'FRI  I-5 Sexton Summit': (42.60, -123.38),
}


def get(url):
    r = subprocess.run(['curl', '-sSfL', '-m', '25', '-A', 'turlock-drive', url], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr.strip()[:200])
    return r.stdout


def text(page):
    return re.sub(r'[ \t]+', ' ', html.unescape(re.sub(r'<[^>]*>', ' ', page)))


def road(n):
    t = text(get(f'https://roads.dot.ca.gov/?roadnumber={n}'))
    m = re.search(r'latest reported as of(.*?)Back to Top', t, re.S)
    if not m:
        raise RuntimeError('page layout changed')
    body = re.sub(r'\s*\n\s*', '\n  ', m.group(1).strip())
    # Southern California is not on the way.
    return re.sub(r'\[IN THE SOUTHERN.*?(?=\[IN THE|$)', '', body, flags=re.S)


def weather(p):
    la, lo = POINTS[p]
    out = []
    for f in json.loads(get(f'https://api.weather.gov/alerts/active?point={la},{lo}'))['features']:
        a = f['properties']
        out.append('ALERT ' + a['headline'])
        if 'Wind' not in a['event']:
            out.append('   ' + ' '.join((a['description'] or '').split())[:700])
    url = json.loads(get(f'https://api.weather.gov/points/{la},{lo}'))['properties']['forecast']
    for q in json.loads(get(url))['properties']['periods'][:7]:
        out.append(f"{q['name']}: {q['detailedForecast']}")
    return '\n  '.join(out)


def bulletin(_):
    t = text(get('https://dot.ca.gov/caltrans-near-me/district-1/d1-popular-links/roadinformationbulletin'))
    rows = [x.strip()[:350] for x in t.split('\n') if re.search(r'U\.S\. (101|199) \(|Route (20|299) \(', x)]
    if not rows:
        raise RuntimeError('page layout changed')
    return '\n  '.join(rows)


def oregon(_):
    rows = [x['attributes'] for x in json.loads(get('https://tripcheck.com/Scripts/map/data/INCD.js'))['features']]
    rows = [a for a in rows if a.get('route') in ('I-5', 'US199', 'US101', 'OR38')]
    return '\n  '.join(f"{a['route']} {a.get('beginMarker')} {a.get('incidentDirection')}: {a.get('odotSeverityDescript')}. {a.get('comments')}" for a in rows) or 'No incidents listed'


def outlook(_):
    t = json.loads(get('https://api.weather.gov/products/types/AFD/locations/EKA/latest'))['productText']
    parts = re.findall(r'\.(?:KEY MESSAGES|HYDROLOGY).*?&&', t, re.S)
    return '\n  '.join(' '.join(p.split()) for p in parts) or t[:1500]


jobs = [(f'Caltrans {n}', road, n) for n in ROADS]
jobs += [('Caltrans District 1 bulletin (work and slides)', bulletin, None), ('Oregon TripCheck', oregon, None), ('NWS Eureka flood outlook', outlook, None)]
jobs += [(p, weather, p) for p in POINTS]


def run(j):
    err = None
    for _ in range(2):
        try:
            return j[1](j[2])
        except Exception as e:
            err = e
    return f'FAILED, not checked: {err}'


with ThreadPoolExecutor(6) as ex:
    for j, r in zip(jobs, ex.map(run, jobs)):
        print(('FAILED ' if r.startswith('FAILED') else '') + f'== {j[0]}\n  {r}\n')
