import { plan, route, stops, TOTAL_RM, type Dir, type Stop } from './data';

// ---------- route position ----------

const COS_LAT = Math.cos((43 * Math.PI) / 180);
const MI_PER_DEG = 69.05;

/** Project a GPS fix onto the route. Returns southbound route mile and distance off the route, in miles. */
export function projectToRoute(lat: number, lon: number): { rm: number; offMi: number } {
  let best = { rm: 0, offMi: Infinity };
  for (let i = 1; i < route.length; i++) {
    const [la1, lo1, m1] = route[i - 1];
    const [la2, lo2, m2] = route[i];
    const ax = lo1 * COS_LAT, ay = la1, bx = lo2 * COS_LAT, by = la2;
    const px = lon * COS_LAT, py = lat;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    const qx = ax + t * dx, qy = ay + t * dy;
    const d = Math.hypot(px - qx, py - qy) * MI_PER_DEG;
    if (d < best.offMi) best = { rm: m1 + t * (m2 - m1), offMi: d };
  }
  return best;
}

export function latLonAt(rm: number): [number, number] {
  for (let i = 1; i < route.length; i++) {
    if (route[i][2] >= rm) {
      const [la1, lo1, m1] = route[i - 1];
      const [la2, lo2, m2] = route[i];
      const t = m2 === m1 ? 0 : (rm - m1) / (m2 - m1);
      return [la1 + t * (la2 - la1), lo1 + t * (lo2 - lo1)];
    }
  }
  const last = route[route.length - 1];
  return [last[0], last[1]];
}

// ---------- time model ----------

const cps = plan.timing.checkpoints;

/** Planning drive minutes from Seattle to a route mile (no stops, no traffic). */
export function driveMinAt(rm: number): number {
  if (rm <= cps[0].rm) return cps[0].driveMin;
  for (let i = 1; i < cps.length; i++) {
    if (rm <= cps[i].rm) {
      const a = cps[i - 1], b = cps[i];
      return a.driveMin + ((rm - a.rm) / (b.rm - a.rm)) * (b.driveMin - a.driveMin);
    }
  }
  const a = cps[cps.length - 2], b = cps[cps.length - 1];
  return b.driveMin + ((rm - b.rm) / (b.rm - a.rm)) * (b.driveMin - a.driveMin);
}

export function driveMinutes(fromRm: number, toRm: number): number {
  return Math.abs(driveMinAt(toRm) - driveMinAt(fromRm));
}

/** Drive minutes plus the planning allowance for stops. */
export function withStops(driveMin: number): number {
  return driveMin * (1 + plan.timing.stopMinutesPerDrivingHour / 60);
}

export const isAhead = (rm: number, dir: Dir, here: number, slack = 0.3) =>
  dir === 'SB' ? rm > here - slack : rm < here + slack;

export const milesAhead = (rm: number, dir: Dir, here: number) => (dir === 'SB' ? rm - here : here - rm);

// ---------- stops ----------

export type Family = 'coffee' | 'gas' | 'rest';
export function family(s: Stop): Family {
  return s.kind === 'gas' ? 'gas' : s.kind === 'rest' ? 'rest' : 'coffee';
}

/** Rest areas are one-sided unless tagged both. */
export function onOurSide(s: Stop, dir: Dir): boolean {
  if (s.kind !== 'rest' || !s.dir) return true;
  const d = s.dir.toLowerCase();
  return d.startsWith('both') || d.startsWith(dir.toLowerCase());
}

export const unconfirmed = (s: Stop) => (s.dir ?? '').includes('check');

export interface Ahead {
  stop: Stop;
  min: number;
  mi: number;
}

export function stopsAhead(here: number, dir: Dir, windowMin: number): Ahead[] {
  const out: Ahead[] = [];
  for (const s of stops) {
    if (!isAhead(s.rm, dir, here) || !onOurSide(s, dir)) continue;
    const min = driveMinutes(here, s.rm);
    if (min > windowMin) continue;
    out.push({ stop: s, min, mi: Math.max(0, milesAhead(s.rm, dir, here)) });
  }
  return out.sort((a, b) => a.mi - b.mi);
}

export interface Group {
  key: string;
  title: string;
  min: number;
  mi: number;
  rm: number;
  items: Ahead[];
}

export function groupKey(s: Stop): string {
  if (s.kind === 'rest') return `rest:${s.name.replace(/ (North|South)bound.*$/i, '')}`;
  if (s.exit) return `exit:${s.state}:${s.exit}`;
  return `mile:${Math.round(s.rm)}`;
}

export function groupTitle(items: Ahead[]): string {
  const s = items[0].stop;
  if (s.kind === 'rest') return `Mile ${Math.round(s.rm)}`;
  if (s.exit) {
    const town = nearestPlace(s.rm, 12);
    return `Exit ${s.exit}${town ? ` · ${town}` : ''}`;
  }
  return `Mile ${Math.round(s.rm)}`;
}

export function groupByExit(list: Ahead[]): Group[] {
  const map = new Map<string, Ahead[]>();
  for (const a of list) {
    const k = groupKey(a.stop);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(a);
  }
  return [...map.entries()]
    .map(([key, items]) => ({
      key,
      title: groupTitle(items),
      min: Math.min(...items.map((i) => i.min)),
      mi: Math.min(...items.map((i) => i.mi)),
      rm: items[0].stop.rm,
      items,
    }))
    .sort((a, b) => a.mi - b.mi);
}

/** Miles from this stop to the next stop of the same family, in the direction of travel. */
export function gapAfter(s: Stop, dir: Dir): number {
  const fam = family(s);
  let best = Infinity;
  for (const o of stops) {
    if (family(o) !== fam || !onOurSide(o, dir)) continue;
    const d = milesAhead(o.rm, dir, s.rm);
    if (d > 1 && d < best) best = d;
  }
  if (best === Infinity) best = dir === 'SB' ? TOTAL_RM - s.rm : s.rm;
  return best;
}

export const GAP_WARN_MI = 25;

export function stopLabel(s: Stop): string {
  if (s.kind === 'gas') {
    const n = s.count ?? 0;
    return s.costco ? `Costco + ${Math.max(0, n - 1)} more` : `${n} station${n === 1 ? '' : 's'}`;
  }
  if (s.kind === 'rest') return s.name.replace(/ Rest Area.*$/i, '').replace(/ Safety$/, '') + ' rest area';
  if (s.kind === 'starbucks') return s.dt ? 'Starbucks drive-through' : 'Starbucks';
  return s.name;
}

export function gasBrands(s: Stop): string {
  return (s.brand ?? '')
    .split(',')
    .map((b) => b.trim())
    .filter((b) => b && b !== '?')
    .join(', ');
}

// ---------- places ----------

export function nearestPlace(rm: number, within = Infinity): string | null {
  let best: { name: string; d: number } | null = null;
  for (const p of plan.places) {
    const d = Math.abs(p.rm - rm);
    if (d <= within && (!best || d < best.d)) best = { name: p.name, d };
  }
  return best?.name ?? null;
}

export function describeWhere(rm: number, dir: Dir): string {
  const ps = plan.places;
  let near = ps[0];
  for (const p of ps) if (Math.abs(p.rm - rm) < Math.abs(near.rm - rm)) near = p;
  const d = rm - near.rm;
  if (Math.abs(d) < 3) return `at ${near.name}`;
  // "north of Roseburg" — southbound route miles grow southward.
  const side = d < 0 ? 'north' : 'south';
  void dir;
  return `${Math.round(Math.abs(d))} mi ${side} of ${near.name}`;
}

export function destination(dir: Dir) {
  return dir === 'SB' ? 'Turlock' : 'Seattle';
}

export function milesToGo(rm: number, dir: Dir) {
  return Math.max(0, Math.round(dir === 'SB' ? TOTAL_RM - rm : rm));
}

// ---------- clock ----------

export function parseHHMM(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

export function fmtClock(minOfDay: number, withAmPm = true): string {
  const m = ((Math.round(minOfDay) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60), mm = m % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const ap = h < 12 ? 'a.m.' : 'p.m.';
  return `${h12}:${String(mm).padStart(2, '0')}${withAmPm ? ` ${ap}` : ''}`;
}

export function fmtDur(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r}` : `${h} h`;
}

export function fmtHours(min: number): string {
  return `${(Math.round(min / 6) / 10).toFixed(1)} h`;
}

export const nowMinOfDay = (d = new Date()) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;

// ---------- starting from home ----------

/** Where the drive from home meets I-5, and the minutes it takes to get there. */
export interface Home {
  rm: number;
  joinMin: number;
}

/** Straight-line miles from a point to the junction where we join I-5. */
export function milesToJoin(lat: number, lon: number): number {
  return Math.hypot((lon - plan.join.lon) * Math.cos((lat * Math.PI) / 180), lat - plan.join.lat) * MI_PER_DEG;
}

/** Rough minutes to the junction, mostly freeway. The user can correct it. */
export const estimateJoinMin = (mi: number) => Math.max(1, Math.round(3 + mi * 1.7));

/** Heading south, off I-5, and not yet past the junction. */
export const beforeJoin = (rm: number, off: boolean, dir: Dir) => off && dir === 'SB' && rm <= plan.join.rm + 0.5;

/** Off the freeway, allowing for a poor GPS fix. */
export const isOffRoute = (offMi: number, accuracyM = 0) => offMi > Math.max(0.3, accuracyM / 1609);

// ---------- live arrival, southbound trip day ----------

/** Minutes from midnight at the start of `date` (local) to a moment. */
export const minSince = (date: string, atMs: number) => (atMs - new Date(`${date}T00:00:00`).getTime()) / 60000;

/**
 * Turlock arrival from where we are now, with the usual stop allowance on the
 * miles left, and how far that is behind (+) or ahead (-) of the day plan.
 * `toJoin` is minutes to the junction, or null once on the route. Returns null
 * when there is nothing useful to say: another day, not left yet, or arrived.
 */
export function liveArrival(rm: number, now: number, leave: number, home: Home, toJoin: number | null) {
  const end = cps[cps.length - 1].rm;
  if (now < 0 || now > 1800 || rm >= end - 1) return null;
  if (toJoin != null && now < leave) return null;
  const from = toJoin != null ? home.rm : rm;
  const eta = now + (toJoin ?? 0) + withStops(driveMinutes(from, end));
  const planned = leave + home.joinMin + withStops(driveMinutes(home.rm, end));
  return { eta, behind: Math.round(eta - planned) };
}

/** Within 5 minutes counts as on plan: the estimate is no finer than that. */
export const behindText = (min: number) =>
  Math.abs(min) <= 5 ? 'on plan' : `${fmtDur(Math.abs(min))} ${min > 0 ? 'behind' : 'ahead of'} plan`;

// ---------- day plan ----------

export interface Row {
  time: number; // minutes since midnight of departure day (may exceed 1440)
  name: string;
  note: string;
  kind: 'place' | 'swap' | 'hot' | 'clear' | 'sun' | 'warn' | 'gas';
  driver?: 'A' | 'B';
}

function inWindow(t: number, from: string, to: string) {
  const tm = ((t % 1440) + 1440) % 1440;
  return tm >= parseHHMM(from) && tm < parseHHMM(to);
}

export function hotspotStatus(rm: number, clock: number, weekend: boolean, dir: Dir) {
  const h = plan.hotspots.find((x) => x.rm === rm);
  if (!h) return null;
  for (const w of h.windows) {
    const dayOk = w.days === 'any' || (w.days === 'weekend') === weekend;
    const dirOk = w.dir === 'any' || w.dir === dir;
    if (dayOk && dirOk && inWindow(clock, w.from, w.to)) return { hit: true, label: w.label };
  }
  return { hit: false, label: weekend ? 'no weekend peak' : 'clear of the peak' };
}

export function southboundDay(leaveMin: number, weekend: boolean, shiftSet: 'long' | 'short', home: Home | null = null): Row[] {
  const at = (rm: number) =>
    home ? leaveMin + home.joinMin + withStops(driveMinAt(rm) - driveMinAt(home.rm)) : leaveMin + withStops(driveMinAt(rm));
  const rows: Row[] = [];
  rows.push({ time: leaveMin, name: home ? 'Leave home' : 'Leave Seattle', note: '', kind: 'place' });
  if (home) rows.push({ time: leaveMin + home.joinMin, name: 'Get on I-5', note: `at ${plan.join.name}, from ${plan.join.via}`, kind: 'place' });
  for (const h of plan.hotspots) {
    if (home && h.rm < home.rm) continue;
    const t = at(h.rm);
    const st = hotspotStatus(h.rm, t, weekend, 'SB')!;
    rows.push({ time: t, name: h.name, note: st.hit ? st.label : st.label, kind: st.hit ? 'hot' : 'clear' });
  }
  for (const s of plan.shifts[shiftSet].SB) rows.push({ time: at(s.rm), name: `Swap · ${s.name}`, note: s.why ?? '', kind: 'swap' });
  for (const g of plan.gasPlan.SB) rows.push({ time: at(g.rm), name: `Gas · ${g.name}`, note: g.why ?? '', kind: 'gas' });
  const sumT = at(plan.daylight.summitRm);
  const dark = sumT % 1440 < parseHHMM(plan.daylight.sunrise) || sumT % 1440 > parseHHMM(plan.daylight.sunset);
  rows.push({ time: sumT, name: 'Siskiyou Summit', note: dark ? 'in the dark' : 'daylight', kind: dark ? 'warn' : 'clear' });
  rows.push({ time: parseHHMM(plan.daylight.valleySunset), name: 'Sunset', note: '', kind: 'sun' });
  for (const p of ['Kelso', 'Roseburg', 'Redding']) {
    const pl = plan.places.find((x) => x.name === p);
    const nearSwap = plan.shifts[shiftSet].SB.some((x) => Math.abs(x.rm - (pl?.rm ?? -99)) < 10);
    if (pl && !nearSwap) rows.push({ time: at(pl.rm), name: p, note: '', kind: 'place' });
  }
  rows.push({ time: at(TOTAL_RM), name: 'Arrive Turlock', note: '', kind: 'place' });
  rows.sort((a, b) => a.time - b.time);
  // Driver letters change at each swap.
  let d: 'A' | 'B' = 'A';
  for (const r of rows) {
    r.driver = d;
    if (r.kind === 'swap') d = d === 'A' ? 'B' : 'A';
  }
  return rows;
}

// ---------- return planner ----------

export function returnPlan(startRm: number, start: number, homeAt: Home | null = null) {
  // Leave I-5 at the home junction, then add the drive to the house.
  const homeAdj = homeAt ? homeAt.joinMin - withStops(driveMinAt(homeAt.rm)) : 0;
  const day2Leave = parseHHMM(plan.return.day2Leave);
  const rise = parseHHMM(plan.daylight.sunrise), set = parseHHMM(plan.daylight.sunset);
  const dark = (t: number) => t % 1440 < rise || t % 1440 > set;
  const summit = plan.daylight.summitRm;
  const nights = plan.return.overnights
    .filter((o) => o.rm < startRm - 5)
    .map((o) => {
      const d1 = withStops(driveMinutes(startRm, o.rm));
      const d2 = withStops(driveMinAt(o.rm)) + homeAdj;
      // When the summit is crossed: today if the town is north of it, else tomorrow.
      const passAt =
        startRm <= summit ? null
        : o.rm < summit ? start + withStops(driveMinutes(startRm, summit))
        : day2Leave + withStops(driveMinutes(o.rm, summit));
      return { ...o, arrive: start + d1, d1, d2, home: day2Leave + d2, passAt, passDark: passAt != null && dark(passAt) };
    });
  const best = nights.reduce<(typeof nights)[number] | null>((b, n) => (!b || Math.abs(n.d1 - n.d2) < Math.abs(b.d1 - b.d2) ? n : b), null);
  // Coast hours in plan.json are driving only, so add the same stop allowance as I-5.
  const coast = plan.return.coast.map((c) => {
    const d1 = withStops(c.day1Hours * 60), d2 = withStops((c.totalHours - c.day1Hours) * 60) + homeAdj;
    return { ...c, d1, d2, arrive: start + d1, home: day2Leave + d2 };
  });
  return { nights, best, coast, through: start + withStops(driveMinAt(startRm)) + homeAdj };
}
