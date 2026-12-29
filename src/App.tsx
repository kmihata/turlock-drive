import { useEffect, useState } from 'react';
import { plan } from './data';
import { beforeJoin, behindText, describeWhere, destination, estimateJoinMin, fmtClock, isOffRoute, liveArrival, milesToGo, milesToJoin, minSince, nowMinOfDay, parseHHMM, type Home } from './model';
import { AllStops, DayPlan, Hotels, Print, Tonight, Where } from './Screens';
import { NextHour } from './NextHour';
import { Coast } from './Coast';
import { nearestCoastTown, onCoast, projectToCoast } from './coast';
import { useHashRoute, useLocation, useOnline, useStored, type Settings } from './state';

const DEFAULTS: Settings = { dir: 'NB', window: 60, view: 'type', gas: false, shiftSet: 'long' };

function statusText(status: string, ageMin: number, at: number | undefined) {
  switch (status) {
    case 'live':
      return `Location live · updated ${new Date(at!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}`;
    case 'stale':
      return `Location ${Math.round(ageMin)} min old · updating`;
    case 'manual':
      return 'Location off · using the town you picked';
    case 'waiting':
      return 'Finding location…';
    case 'denied':
      return 'Location off · not allowed';
    default:
      return 'Location unavailable';
  }
}

export function App() {
  const [route] = useHashRoute();
  const [saved, setSaved] = useStored<Settings>('settings', DEFAULTS);
  const s: Settings = { ...DEFAULTS, ...saved };
  const set = (p: Partial<Settings>) => setSaved({ ...s, ...p });
  const [manual, setManual] = useStored<number | null>('manualRm', null);
  const [savedMin, setJoinMin] = useStored<number | null>('joinMin', null);
  const home: Home = { rm: plan.join.rm, joinMin: savedMin ?? plan.join.defaultMin };
  const [leave, setLeave] = useStored('leave', parseHHMM(plan.defaultLeave));
  const loc = useLocation(manual);
  const online = useOnline();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const pos = loc.pos;
  const off = pos?.source === 'gps' && isOffRoute(pos.offMi, pos.accuracy);
  // Before the junction, the trip along I-5 starts at the junction, not at the
  // nearest bit of freeway.
  const joining = pos != null && beforeJoin(pos.rm, off, s.dir);
  const here = joining ? plan.join.rm : (pos?.rm ?? null);
  const joinMi = pos?.lat != null ? milesToJoin(pos.lat, pos.lon!) : 0;
  const est = estimateJoinMin(joinMi);
  // Trust the saved minutes at home; once clearly on the way, use distance.
  const joinMin = savedMin != null && est >= savedMin * 0.7 ? savedMin : est;
  // Timed from the location fix, so an old fix does not make us look late.
  const live = pos && s.dir === 'SB' ? liveArrival(here!, minSince(plan.defaultTripDay, pos.at), leave, home, joining ? joinMin : null) : null;
  const [name, ...rest] = route.split('/');
  const pill = loc.status === 'live' ? 'live' : loc.status === 'stale' || loc.status === 'manual' || loc.status === 'waiting' ? loc.status : 'off';
  const st = statusText(loc.status, loc.ageMin, loc.pos?.at);

  // Where we are on the coast way home, when GPS puts us near it.
  const cp = pos?.source === 'gps' && pos.lat != null ? projectToCoast(pos.lat, pos.lon!) : null;
  const coastMi = cp && cp.offMi < 5 ? cp.mi : null;
  const coasting = cp != null && onCoast(cp.offMi, pos!.offMi);

  // Day plan only covers the drive down; heading home, an old link to it opens Next hour.
  const needsHere = name === 'next' || name === 'all' || name === '' || (name === 'day' && s.dir === 'NB');
  let body;
  if (needsHere && here == null) {
    body = (
      <div className="empty">
        {loc.status === 'waiting' ? 'Waiting for a location fix. ' : 'No location. '}
        The stop list needs to know where you are. <a href="#/where">Pick the nearest town</a> or allow location for this site.
      </div>
    );
  } else if (needsHere && coasting) body = <div className="empty">This list covers I-5, which is {Math.round(pos!.offMi)} mi away.</div>;
  else if (name === 'coast') body = <Coast gpsMi={coastMi} />;
  else if (name === 'all') body = <AllStops s={s} here={here!} />;
  else if (name === 'day' && s.dir === 'SB') body = <DayPlan s={s} set={set} home={home} setJoinMin={setJoinMin} pos={pos} leave={leave} setLeave={setLeave} />;
  else if (name === 'tonight') body = <Tonight here={here ?? 840} dir={s.dir} home={home} />;
  else if (name === 'hotels') body = <Hotels town={decodeURIComponent(rest.join('/') || 'Medford')} />;
  else if (name === 'where')
    body = <Where s={s} set={set} manual={manual} setManual={setManual} status={st} retry={loc.retry} />;
  else if (name === 'print') body = <Print />;
  else body = <NextHour s={s} set={set} here={here!} />;

  const tab = needsHere ? 'next' : name === 'hotels' ? 'tonight' : name === 'print' ? 'where' : name;

  return (
    <div className="app">
      {name !== 'print' && (
        <header className="top">
          <div className="meta">
            <span>{fmtClock(nowMinOfDay())}</span>
            <span>{online ? '' : 'Offline · '}plan {plan.version}</span>
          </div>
          {name === 'coast' ? (
            <div className="where">
              Coast way home
              <small>{coastMi != null ? `Near ${nearestCoastTown(coastMi)} · CA-20, US-101, US-199` : 'Turlock to Grants Pass by CA-20, US-101 and US-199'}</small>
            </div>
          ) : here != null ? (
            <div className="where">
              {joining ? 'Not on I-5 yet' : off ? 'Off I-5' : `I-5 ${s.dir === 'SB' ? 'South' : 'North'} · ${describeWhere(here, s.dir)}`}
              <small>
                {joining ? `${plan.join.via} to I-5 at ${plan.join.name}, ${Math.round(joinMi)} mi away` : off ? `I-5 is ${pos!.offMi.toFixed(1)} mi away, ${describeWhere(here, s.dir)}` : `${milesToGo(here, s.dir)} mi to ${destination(s.dir)}`}
              </small>
              {live && (
                <div className="eta">
                  Turlock about {fmtClock(live.eta)} <span className={live.behind > 5 ? 'late' : ''}>· {behindText(live.behind)}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="where">{s.dir === 'SB' ? 'To Turlock' : 'Heading home'}</div>
          )}
          <a className={`pill ${pill}`} href="#/where">
            <span className="dot" />
            {st}
          </a>
        </header>
      )}
      <main>
        {joining && needsHere && (
          <div className="banner info">
            Times below start at {plan.join.name}. Add about {joinMin} min to get there.
          </div>
        )}
        {coasting && needsHere && (
          <a className="btn amber" href="#/coast">You're on the coast route: show coast stops</a>
        )}
        {loc.pos && loc.pos.offMi > 3 && !joining && !coasting && needsHere && (
          <div className="banner warn">
            Off plan · {Math.round(loc.pos.offMi)} mi from I-5. Times assume you rejoin near mile {Math.round(loc.pos.rm)}. For other options on this road, ask R2.
          </div>
        )}
        {body}
      </main>
      <nav className="tabs" aria-label="Screens">
        <a href="#/next" aria-current={tab === 'next' ? 'page' : undefined}>Next hour</a>
        {s.dir === 'SB' && <a href="#/day" aria-current={tab === 'day' ? 'page' : undefined}>Day plan</a>}
        <a href="#/tonight" aria-current={tab === 'tonight' ? 'page' : undefined}>Tonight</a>
        <a href="#/coast" aria-current={tab === 'coast' ? 'page' : undefined}>Coast</a>
        <a href="#/where" aria-current={tab === 'where' ? 'page' : undefined}>Where</a>
      </nav>
    </div>
  );
}
