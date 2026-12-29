# Turlock drive

A phone companion for the Seattle ↔ Turlock drive: south Sun Dec 27,
2026, home starting Thu Dec 31, possibly overnight, arriving Fri Jan 1. It answers
"what's in the next half hour or hour?" from stops researched before the trip.
Google Maps does navigation, traffic and live time estimates; every stop has a
Maps button that hands off to it.

**Screens:** Next hour (by type or by time, gas on/off), All stops, Day plan (only when Direction is To Turlock)
(departure slider, hotspots, driver swaps), Tonight (overnight options heading
home), Coast (CA-20, US-101 and US-199 stops, Turlock to Grants Pass), Hotels, Where (location, picked town, printable backup).

## Replanning from the road

Edit `data/plan.json` on github.com or in the GitHub app and commit to `main`.
The workflow checks the data, builds and deploys in about two minutes. Opening
the app picks up the new version (the plan version shows top right). If the
check fails, nothing deploys and the last good version stays live.

- `data/plan.json` — timing checkpoints, hotspots, driver swaps, gas plan,
  branches (I-205, coast), overnight towns, hotels. Route miles (`rm`) are
  southbound miles from downtown Seattle.
- `data/stops.json` — stops from OpenStreetMap (Overpass, 2026-12-12 and 12-22)
  and Caltrans rest areas. Not checked on the ground; hours are not holiday hours.
- `data/coast.json` — the coast way home: route line with minutes, towns, stops,
  and dated road notes (`roads`). Its miles (`mi`) count from Turlock.
- `data/route.json` — simplified route line (OSRM), used to place a GPS fix.

**Kept out of this public repo:** exact home and Turlock addresses, travellers'
names, booking confirmation numbers. The drive starts at a
freeway junction (`join` in plan.json); minutes from home are saved on the phone. A booking can be saved on the phone, where
it stays.

## Develop

```
npm install
npm run dev      # http://localhost:5173/turlock-drive/
npm run check    # typecheck, data tests, build
```

Data: © OpenStreetMap contributors (ODbL); Caltrans; OSRM.

**Road check:** `ROADCHECK.md` has the rules for choosing the way home; `scripts/roadcheck.py` prints live conditions to judge against them.
