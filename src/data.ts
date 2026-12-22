import { z } from 'zod';
import planJson from '../data/plan.json';
import stopsJson from '../data/stops.json';
import routeJson from '../data/route.json';

const hhmm = z.string().regex(/^\d{2}:\d{2}$/, 'time must be HH:MM');
const dir = z.enum(['SB', 'NB']);

const named = z.object({ name: z.string().min(1), rm: z.number().min(0).max(845), why: z.string().optional() });
const link = z.object({ label: z.string(), url: z.string().url() });

export const PlanSchema = z.object({
  version: z.string(),
  updated: z.string(),
  note: z.string().optional(),
  timing: z.object({
    stopMinutesPerDrivingHour: z.number().min(0).max(30),
    checkpoints: z
      .array(z.object({ name: z.string(), rm: z.number(), driveMin: z.number() }))
      .min(2)
      .refine(
        (cs) => cs.every((c, i) => i === 0 || (c.rm > cs[i - 1].rm && c.driveMin > cs[i - 1].driveMin)),
        'checkpoints must increase in rm and driveMin',
      ),
  }),
  places: z.array(z.object({ name: z.string(), rm: z.number() })).min(2),
  // Where the drive from home meets I-5. A junction, never a home address.
  join: z.object({ name: z.string(), via: z.string(), rm: z.number(), lat: z.number(), lon: z.number(), defaultMin: z.number() }),
  hotspots: z.array(
    z.object({
      name: z.string(),
      rm: z.number(),
      note: z.string(),
      windows: z.array(
        z.object({
          days: z.enum(['weekday', 'weekend', 'any']),
          from: hhmm,
          to: hhmm,
          dir: z.enum(['SB', 'NB', 'any']),
          label: z.string(),
        }),
      ),
    }),
  ),
  daylight: z.object({ summitRm: z.number(), sunrise: hhmm, sunset: hhmm, valleySunset: hhmm }),
  tripDays: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), label: z.string(), weekend: z.boolean() })).min(1),
  defaultTripDay: z.string(),
  defaultLeave: hhmm,
  shifts: z.object({
    long: z.object({ label: z.string(), SB: z.array(named), NB: z.array(named) }),
    short: z.object({ label: z.string(), SB: z.array(named), NB: z.array(named) }),
  }),
  gasPlan: z.object({ SB: z.array(named), NB: z.array(named) }),
  branches: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      dir,
      rm: z.number(),
      rejoinRm: z.number(),
      planned: z.string(),
      alternate: z.string(),
      note: z.string(),
      compare: z.string().url(),
      links: z.array(link).optional(),
    }),
  ),
  passLinks: z.array(link),
  return: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    label: z.string(),
    homeLabel: z.string(),
    defaultLeave: hhmm,
    day2Leave: hhmm,
    overnights: z.array(z.object({ town: z.string(), rm: z.number(), side: z.string() })),
    coast: z.array(
      z.object({ name: z.string(), town: z.string(), night: z.string(), day1Hours: z.number(), totalHours: z.number(), note: z.string() }),
    ),
  }),
  hotels: z.array(
    z.object({
      town: z.string(),
      name: z.string(),
      exit: z.string(),
      rate: z.string(),
      query: z.string(),
      score: z.number().optional(),
      cancelBy: z.string().optional(),
      book: z.string().url().optional(),
    }),
  ),
  hotelsChecked: z.string(),
});

export const StopKind = z.enum(['starbucks', 'cafe', 'dutch_bros', 'gas', 'rest']);
export const StopSchema = z.object({
  kind: StopKind,
  name: z.string().min(1),
  brand: z.string().optional(),
  state: z.string(),
  lat: z.number().min(36).max(48),
  lon: z.number().min(-125).max(-119),
  exit: z.string().optional(),
  rm: z.number().min(0).max(845),
  off: z.number().min(0),
  dir: z.string().optional(),
  hours: z.string().optional(),
  dt: z.string().optional(),
  costco: z.boolean().optional(),
  count: z.number().optional(),
  source: z.string().optional(),
  maps: z.string().url(),
});
export const StopsSchema = z.object({
  meta: z.object({ generated: z.string() }).passthrough(),
  stops: z.array(StopSchema).min(1),
});
export const RouteSchema = z.object({
  note: z.string(),
  points: z.array(z.tuple([z.number(), z.number(), z.number()])).min(100),
});

export type Plan = z.infer<typeof PlanSchema>;
export type Stop = z.infer<typeof StopSchema>;
export type Dir = z.infer<typeof dir>;

// Parsed at startup. A bad edit fails CI (see data.test.ts) before it can deploy.
export const plan: Plan = PlanSchema.parse(planJson);
export const stopsFile = StopsSchema.parse(stopsJson);
export const stops: Stop[] = [...stopsFile.stops].sort((a, b) => a.rm - b.rm);
export const route = RouteSchema.parse(routeJson).points;
export const TOTAL_RM = route[route.length - 1][2];
