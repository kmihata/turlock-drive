import { describe, expect, it } from 'vitest';
import planJson from '../data/plan.json';
import stopsJson from '../data/stops.json';
import routeJson from '../data/route.json';
import { PlanSchema, RouteSchema, StopsSchema } from './data';
import { driveMinAt, driveMinutes, projectToRoute, stopsAhead, gapAfter, southboundDay, parseHHMM, returnPlan } from './model';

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
});
