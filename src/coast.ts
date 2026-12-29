import { z } from 'zod';
import coastJson from '../data/coast.json';
import { StopKind } from './data';
import type { Family } from './model';

// The coast way home has its own miles and minutes, counted from Turlock in the
// direction we drive it: I-5 to Williams, CA-20, US-101 to Crescent City, then US-199 to Grants Pass.

const CoastStop = z.object({
  kind: StopKind,
  name: z.string().min(1),
  brand: z.string().optional(),
  town: z.string(),
  lat: z.number().min(37).max(43),
  lon: z.number().min(-125).max(-120),
  exit: z.string().optional(),
  mi: z.number().min(0),
  off: z.number().min(0),
  dt: z.string().optional(),
  hours: z.string().optional(),
  note: z.string().optional(),
  source: z.string(),
  maps: z.string().url(),
});

export const CoastSchema = z.object({
  note: z.string(),
  checked: z.string(),
  towns: z.array(z.object({ name: z.string(), mi: z.number() })).min(2),
  roads: z.object({ checked: z.string(), items: z.array(z.string()), links: z.array(z.object({ label: z.string(), url: z.string().url() })) }),
  choice: z.object({
    routes: z.array(z.object({ name: z.string(), good: z.string(), bad: z.string() })),
    rules: z.array(z.string()),
  }),
  // Stops on CA-299, the backup from Redding to US-101 at Arcata.
  backup: z.array(z.object({ kind: StopKind, name: z.string(), town: z.string(), detail: z.string(), maps: z.string().url() })),
  // [lat, lon, miles from Turlock, drive minutes from Turlock]
  points: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])).min(100),
  stops: z.array(CoastStop).min(1),
});

export type CoastStopT = z.infer<typeof CoastStop>;
export const coast = CoastSchema.parse(coastJson);
export const COAST_MI = coast.points[coast.points.length - 1][2];

const COS = Math.cos((40.5 * Math.PI) / 180);

/** Project a GPS fix onto the coast route. */
export function projectToCoast(lat: number, lon: number): { mi: number; offMi: number } {
  let best = { mi: 0, offMi: Infinity };
  for (let i = 1; i < coast.points.length; i++) {
    const [la1, lo1, m1] = coast.points[i - 1];
    const [la2, lo2, m2] = coast.points[i];
    const dx = (lo2 - lo1) * COS, dy = la2 - la1;
    const px = (lon - lo1) * COS, py = lat - la1;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
    const d = Math.hypot(px - t * dx, py - t * dy) * 69.05;
    if (d < best.offMi) best = { mi: m1 + t * (m2 - m1), offMi: d };
  }
  return best;
}

/** Drive minutes from Turlock to a coast mile, without stops or traffic. */
export function coastMinAt(mi: number): number {
  const ps = coast.points;
  for (let i = 1; i < ps.length; i++) {
    if (ps[i][2] >= mi) {
      const a = ps[i - 1], b = ps[i];
      return a[3] + (b[2] === a[2] ? 0 : ((mi - a[2]) / (b[2] - a[2])) * (b[3] - a[3]));
    }
  }
  return ps[ps.length - 1][3];
}

export interface CoastAhead {
  stop: CoastStopT;
  min: number;
  gap: number; // miles to the next stop of the same kind of thing
}

export const coastFamily = (s: Pick<CoastStopT, 'kind'>): Family => (s.kind === 'gas' ? 'gas' : s.kind === 'rest' ? 'rest' : 'coffee');

/** Stops ahead within a number of drive minutes, in the order we reach them. */
export function coastAhead(here: number, windowMin: number, show: 'all' | Family): CoastAhead[] {
  const t0 = coastMinAt(here);
  return coast.stops
    .filter((s) => s.mi > here - 0.3 && (show === 'all' || coastFamily(s) === show))
    .map((stop) => {
      const next = coast.stops.filter((o) => coastFamily(o) === coastFamily(stop) && o.mi > stop.mi + 1).reduce((m, o) => Math.min(m, o.mi), COAST_MI);
      return { stop, min: Math.max(0, coastMinAt(stop.mi) - t0), gap: next - stop.mi };
    })
    .filter((a) => a.min <= windowMin)
    .sort((a, b) => a.stop.mi - b.stop.mi);
}

export function nearestCoastTown(mi: number): string {
  return coast.towns.reduce((b, t) => (Math.abs(t.mi - mi) < Math.abs(b.mi - mi) ? t : b)).name;
}

/** The I-5 and coast routes share roads near Turlock and Grants Pass, so ask for a clear difference. */
export const onCoast = (coastOff: number, i5Off: number) => coastOff < 3 && i5Off > 3;
