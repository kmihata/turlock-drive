import { describe, expect, it } from 'vitest';
import planJson from '../data/plan.json';
import stopsJson from '../data/stops.json';
import routeJson from '../data/route.json';
import { PlanSchema, RouteSchema, StopsSchema } from './data';
import { driveMinAt, driveMinutes, projectToRoute, stopsAhead, gapAfter, southboundDay, parseHHMM, returnPlan, isOffRoute, estimateJoinMin, withStops, beforeJoin, milesToJoin, liveArrival, behindText } from './model';
import { coast, coastAhead, coastFamily, coastMinAt, COAST_MI, onCoast, projectToCoast } from './coast';

// CI runs this before every deploy: a bad edit to data/*.json fails here and
// the last good version stays live.
describe('data files', () => {
  it('plan.json is valid', () => {
    const r = PlanSchema.safeParse(planJson);
    if (!r.success) throw new Error(JSON.stringify(r.error.issues, null, 2));
  });
  it('stops.json is valid', () => {
    const r = StopsSchema.safeParse(stopsJson);
    if (!r.success) throw new Error(JSON.stringify(r.error.issues.slice(0, 5), null, 2));
  });
  it('route.json is valid', () => {
    expect(RouteSchema.safeParse(routeJson).success).toBe(true);
  });
  it('plan miles all sit on the route', () => {
    const p = PlanSchema.parse(planJson);
    const all = [...p.places, ...p.shifts.long.SB, ...p.shifts.long.NB, ...p.shifts.short.SB, ...p.shifts.short.NB, ...p.gasPlan.SB, ...p.gasPlan.NB];
    for (const x of all) expect(x.rm, x.name).toBeLessThanOrEqual(845);
  });
  it('uses the trip dates: leave Dec 27, return Dec 31, home Jan 1', () => {
    const p = PlanSchema.parse(planJson);
    expect(p.tripDays.map((t) => t.date)).toEqual(['2026-12-27']);
    expect(p.defaultTripDay).toBe('2026-12-27');
    expect(p.return.date).toBe('2026-12-31');
    expect(p.return.homeLabel).toBe('Fri Jan 1');
    for (const h of p.hotels) if (h.book) expect(h.book).toContain('checkin=2026-12-31&checkout=2027-01-01');
  });
  it('keeps private details out of the public repo', () => {
    const text = JSON.stringify(planJson);
    expect(text).not.toMatch(/confirmation\s*(#|no|number)?\s*[:#]?\s*[A-Z0-9]{6,}/i);
  });
});

describe('model', () => {
  it('projects Roseburg onto the route near mile 350', () => {
    const { rm, offMi } = projectToRoute(43.22, -123.35);
    expect(rm).toBeGreaterThan(345);
    expect(rm).toBeLessThan(355);
    expect(offMi).toBeLessThan(1);
  });
  it('whole trip is about 13 h of driving', () => {
    expect(driveMinAt(840)).toBeGreaterThan(760);
    expect(driveMinutes(840, 0)).toBe(driveMinutes(0, 840));
  });
  it('finds the Roseburg-area stops southbound', () => {
    const a = stopsAhead(347, 'SB', 60);
    expect(a.length).toBeGreaterThan(5);
    expect(a.every((x) => x.stop.rm > 346)).toBe(true);
  });
  it('flags the coffee gap south of Canyonville', () => {
    const last = stopsAhead(347, 'SB', 60).filter((x) => x.stop.kind !== 'gas' && x.stop.kind !== 'rest').pop()!;
    expect(gapAfter(last.stop, 'SB')).toBeGreaterThan(25);
  });
  it('4 a.m. Saturday arrives in Turlock around 6:30 p.m.', () => {
    const rows = southboundDay(parseHHMM('04:00'), true, 'long');
    const t = rows[rows.length - 1].time;
    expect(t).toBeGreaterThan(parseHHMM('17:45'));
    expect(t).toBeLessThan(parseHHMM('19:15'));
  });
  it('flags the summit by when it is crossed, not when the town is reached', () => {
    const at = (leave: string) => returnPlan(840, parseHHMM(leave)).nights.find((n) => n.town === 'Medford')!;
    expect(at('08:00').passDark).toBe(false);
    expect(at('12:00').passDark).toBe(true);
    // Leaving at 10:15 reaches Medford after sunset, but the summit itself is crossed in daylight.
    expect(at('10:15').arrive).toBeGreaterThan(parseHHMM('16:45'));
    expect(at('10:15').passDark).toBe(false);
  });
  it('every overnight town, I-5 and coast, has hotels', () => {
    const p = PlanSchema.parse(planJson);
    for (const t of [...p.return.overnights, ...p.return.coast]) expect(p.hotels.some((h) => h.town === t.town), t.town).toBe(true);
  });
  it('starts and ends at home when home is set', () => {
    const home = { rm: 8, joinMin: 12 };
    const four = parseHHMM('04:00');
    const last = (r: ReturnType<typeof southboundDay>) => r[r.length - 1].time;
    const base = southboundDay(four, true, 'long'), mine = southboundDay(four, true, 'long', home);
    expect(mine[0]).toMatchObject({ name: 'Leave home', time: four });
    expect(mine[1]).toMatchObject({ name: 'Get on I-5', time: four + 12 });
    const shift = 12 - withStops(driveMinAt(8));
    expect(last(mine) - last(base)).toBeCloseTo(shift);
    const a = returnPlan(840, 600), b = returnPlan(840, 600, home);
    expect(b.nights[0].home - a.nights[0].home).toBeCloseTo(shift);
    expect(b.through - a.through).toBeCloseTo(shift);
    expect(b.coast[0].home - a.coast[0].home).toBeCloseTo(shift);
  });
  it('joins I-5 at Southcenter, from I-405', () => {
    const { join } = PlanSchema.parse(planJson);
    const j = projectToRoute(join.lat, join.lon);
    expect(Math.abs(j.rm - join.rm)).toBeLessThan(0.5);
    expect(j.offMi).toBeLessThan(0.3);
    // Made-up Eastside spots: a park in Bellevue, and I-405 in Renton.
    for (const [lat, lon] of [[47.612, -122.204], [47.5, -122.2]]) {
      const p = projectToRoute(lat, lon);
      expect(beforeJoin(p.rm, isOffRoute(p.offMi, 20), 'SB')).toBe(true);
    }
    expect(estimateJoinMin(milesToJoin(47.612, -122.204))).toBeGreaterThan(estimateJoinMin(milesToJoin(47.5, -122.2)));
    const past = projectToRoute(42.33, -122.98);
    expect(beforeJoin(past.rm, true, 'SB')).toBe(false);
  });
  it('has coffee and gas soon after Southcenter, with exits in order', () => {
    const { join } = PlanSchema.parse(planJson);
    const a = stopsAhead(join.rm, 'SB', 60).filter((x) => x.stop.exit && x.stop.rm < 57);
    expect(a.some((x) => x.stop.kind === 'starbucks' && x.min < 10)).toBe(true);
    expect(a.some((x) => x.stop.kind === 'gas' && x.min < 10)).toBe(true);
    const nums = a.map((x) => parseInt(x.stop.exit!, 10));
    expect(nums).toEqual([...nums].sort((x, y) => y - x));
  });
  it('updates the Turlock arrival from where we are', () => {
    const home = { rm: 11.36, joinMin: 30 };
    const rows = southboundDay(240, true, 'long', home);
    const planned = rows[rows.length - 1].time;
    const at = (rm: number) => 270 + withStops(driveMinutes(home.rm, rm));
    // At home at leave time, and on schedule at Medford: matches the day plan.
    expect(liveArrival(11.36, 240, 240, home, 30)!.eta).toBeCloseTo(planned, 0);
    const medford = liveArrival(441, at(441), 240, home, null)!;
    expect(medford.eta).toBeCloseTo(planned, 0);
    expect(behindText(medford.behind)).toBe('on plan');
    expect(behindText(liveArrival(441, at(441) + 35, 240, home, null)!.behind)).toBe('35 min behind plan');
    expect(behindText(liveArrival(441, at(441) - 20, 240, home, null)!.behind)).toBe('20 min ahead of plan');
    // Nothing to say the night before, before leaving, or once there.
    expect(liveArrival(11.36, -100, 240, home, 30)).toBeNull();
    expect(liveArrival(11.36, 200, 240, home, 30)).toBeNull();
    expect(liveArrival(839.8, 1130, 240, home, null)).toBeNull();
  });
});

describe('coast way home', () => {
  const town = (n: string) => coast.towns.find((t) => t.name === n)!.mi;
  it('runs from Turlock by Williams, CA-20, US-101 and US-199 to Grants Pass', () => {
    expect(projectToCoast(39.1546, -122.1494).offMi).toBeLessThan(1); // Williams
    expect(projectToCoast(39.1647, -122.9106).offMi).toBeLessThan(1); // Upper Lake
    expect(projectToCoast(37.97, -122.52).offMi).toBeGreaterThan(30); // not San Rafael
    expect(COAST_MI).toBeGreaterThan(500);
    expect(Math.abs(projectToCoast(41.7558, -124.2026).mi - town('Crescent City'))).toBeLessThan(2);
    expect(Math.abs(projectToCoast(42.163, -123.648).mi - town('Cave Junction'))).toBeLessThan(2);
    const h = coastMinAt(town('Crescent City')) / 60;
    expect(h).toBeGreaterThan(7.5);
    expect(h).toBeLessThan(9.5);
    for (let i = 1; i < coast.points.length; i++) {
      expect(coast.points[i][2]).toBeGreaterThanOrEqual(coast.points[i - 1][2]);
      expect(coast.points[i][3]).toBeGreaterThanOrEqual(coast.points[i - 1][3]);
    }
  });
  it('has coffee, gas and a rest area on both halves', () => {
    const cc = town('Crescent City');
    for (const f of ['coffee', 'gas', 'rest'] as const) {
      expect(coast.stops.some((s) => coastFamily(s) === f && s.mi < cc - 5), f).toBe(true);
      expect(coast.stops.some((s) => coastFamily(s) === f && s.mi > cc + 5), f).toBe(true);
    }
  });
  it('lists only stops ahead, in driving order', () => {
    const a = coastAhead(town('Willits'), 120, 'all');
    expect(a.length).toBeGreaterThan(3);
    expect(a.every((x) => x.stop.mi > town('Willits') - 0.5 && x.min <= 120)).toBe(true);
    expect(a.map((x) => x.stop.mi)).toEqual(a.map((x) => x.stop.mi).sort((x, y) => x - y));
  });
  it('tells the coast from I-5', () => {
    const at = (la: number, lo: number) => onCoast(projectToCoast(la, lo).offMi, projectToRoute(la, lo).offMi);
    expect(at(40.8, -124.16)).toBe(true); // Eureka
    expect(at(42.33, -122.88)).toBe(false); // Medford
    expect(at(37.797, -121.216)).toBe(false); // Manteca, on both
  });
});
