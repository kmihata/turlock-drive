import { plan, stops, type Dir, type Stop } from './data';
import {
  GAP_WARN_MI,
  driveMinutes,
  family,
  fmtClock,
  fmtDur,
  gapAfter,
  gasBrands,
  groupByExit,
  isAhead,
  milesAhead,
  nowMinOfDay,
  onOurSide,
  stopLabel,
  stopsAhead,
  type Ahead,
  type Family,
  type Group,
} from './model';
import type { Settings } from './state';
import { MapsButton, Mins, Seg, Switch, Tag } from './ui';

const COFFEE_RANK = (s: Stop) => (s.kind === 'starbucks' ? (s.dt ? 0 : 1) : s.kind === 'cafe' ? 2 : 3);

function bestCoffee(items: Ahead[]): Ahead | undefined {
  return items.filter((i) => family(i.stop) === 'coffee').sort((a, b) => COFFEE_RANK(a.stop) - COFFEE_RANK(b.stop) || a.stop.off - b.stop.off)[0];
}

/** The next stop of a family beyond the window, for honest empty states. */
function nextBeyond(here: number, dir: Dir, fam: Family, windowMin: number) {
  const s = stops
    .filter((s) => family(s) === fam && onOurSide(s, dir) && isAhead(s.rm, dir, here))
    .map((s) => ({ s, min: driveMinutes(here, s.rm), mi: milesAhead(s.rm, dir, here) }))
    .filter((x) => x.min > windowMin)
    .sort((a, b) => a.mi - b.mi)[0];
  return s;
}

function gapNote(s: Stop, dir: Dir, what: string) {
  const g = gapAfter(s, dir);
  return g >= GAP_WARN_MI ? `Then no ${what} for ${Math.round(g)} mi` : null;
}

export function NextHourControls({ s, set, here }: { s: Settings; set: (p: Partial<Settings>) => void; here: number }) {
  const fill = plan.gasPlan[s.dir].find((g) => isAhead(g.rm, s.dir, here));
  const fillMin = fill ? driveMinutes(here, fill.rm) : null;
  return (
    <>
      <div className="row">
        <Seg label="Window" value={s.window} onChange={(v) => set({ window: v })} options={[{ v: 30, label: '30 min' }, { v: 60, label: '60 min' }]} />
        <Seg label="Order" value={s.view} onChange={(v) => set({ view: v })} options={[{ v: 'type', label: 'By type' }, { v: 'time', label: 'By time' }]} />
      </div>
      <div className="switch-row">
        <span className="lbl">
          <b>{s.gas ? 'Gas · showing every station' : 'Gas · hidden'}</b>
          <span>
            {s.gas
              ? 'Stays on until you turn it off'
              : fill
                ? `Planned fill: ${fill.name}, about ${fmtDur(fillMin!)}`
                : 'No planned fill ahead'}
          </span>
        </span>
        <Switch on={s.gas} onChange={(v) => set({ gas: v })} label="Show gas stations" />
      </div>
    </>
  );
}

export function SwapBar({ s, here }: { s: Settings; here: number }) {
  const next = plan.shifts[s.shiftSet][s.dir].find((x) => isAhead(x.rm, s.dir, here, -1));
  if (!next) return null;
  const min = driveMinutes(here, next.rm);
  const text = (
    <span>
      <b>Swap ~{fmtClock(nowMinOfDay() + min, false)}</b> · {next.name}, {fmtDur(min)}
    </span>
  );
  // The Day plan it opens only covers the drive down.
  if (s.dir === 'NB') return <div className="swapbar">{text}</div>;
  return (
    <a className="swapbar" href="#/day">
      {text}
      <span className="chev">›</span>
    </a>
  );
}

export function Branches({ s, here }: { s: Settings; here: number }) {
  const ahead = plan.branches.filter((b) => b.dir === s.dir && isAhead(b.rm, s.dir, here, -0.5) && driveMinutes(here, b.rm) <= s.window + 10);
  const summit = plan.daylight.summitRm;
  const summitMin = isAhead(summit, s.dir, here) ? driveMinutes(here, summit) : Infinity;
  const showPass = summitMin <= 120 && !ahead.some((b) => b.links);
  return (
    <>
      {ahead.map((b) => (
        <div className="branch" key={b.id}>
          <h3>
            Branch in {fmtDur(driveMinutes(here, b.rm))}: {b.name}
          </h3>
          <div className="opts">
            <span>● {b.planned} · planned</span>
            <span>○ {b.alternate}</span>
          </div>
          <span className="sub" style={{ fontSize: 14, color: 'var(--dim)' }}>{b.note}</span>
          <div className="links">
            <a className="btn" href={b.compare} target="_blank" rel="noopener">Compare in Google Maps</a>
            {b.links?.map((l) => (
              <a key={l.url} className="btn ghost" href={l.url} target="_blank" rel="noopener">{l.label}</a>
            ))}
          </div>
        </div>
      ))}
      {showPass && (
        <div className="branch">
          <h3>Siskiyou Summit in {fmtDur(summitMin)}</h3>
          <div className="links">
            {plan.passLinks.map((l) => (
              <a key={l.url} className="btn ghost" href={l.url} target="_blank" rel="noopener">{l.label}</a>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function StopCard({ a, sub, warn }: { a: Ahead; sub: string; warn?: string | null }) {
  return (
    <div className="card">
      <Mins min={a.min} />
      <div className="body">
        <span className="title">{stopLabel(a.stop)}</span>
        <span className="sub">{sub}</span>
        {warn && <span className="warnline">{warn}</span>}
      </div>
      <MapsButton href={a.stop.maps} label={stopLabel(a.stop)} />
    </div>
  );
}

function exitText(st: Stop) {
  return st.exit ? `Exit ${st.exit}` : `Mile ${Math.round(st.rm)}`;
}

function Empty({ here, dir, fam, windowMin, what }: { here: number; dir: Dir; fam: Family; windowMin: number; what: string }) {
  const n = nextBeyond(here, dir, fam, windowMin);
  return (
    <div className="empty">
      No {what} in the next {windowMin} min.
      {n ? ` Next: ${stopLabel(n.s)}, ${exitText(n.s).toLowerCase()}, in about ${fmtDur(n.min)}.` : ' None left on the route.'}
    </div>
  );
}

export function ByType({ s, here }: { s: Settings; here: number }) {
  const list = stopsAhead(here, s.dir, s.window);
  const groups = groupByExit(list);

  const coffee = groups.map((g) => bestCoffee(g.items)).filter((x): x is Ahead => !!x).slice(0, 3);
  const rest = list.filter((a) => a.stop.kind === 'rest').slice(0, 2);
  const gas = groups.filter((g) => g.items.some((i) => i.stop.kind === 'gas'));

  return (
    <>
      <section className="fam">
        <h2>COFFEE</h2>
        {coffee.length === 0 && <Empty here={here} dir={s.dir} fam="coffee" windowMin={s.window} what="coffee" />}
        {coffee.map((a, i) => (
          <StopCard
            key={a.stop.lat + ',' + a.stop.lon}
            a={a}
            sub={`${exitText(a.stop)} · ${a.stop.off.toFixed(1)} mi off`}
            warn={i === coffee.length - 1 ? gapNote(a.stop, s.dir, 'coffee') : null}
          />
        ))}
      </section>
      <section className="fam">
        <h2>REST AREA · {s.dir === 'SB' ? 'SOUTHBOUND' : 'NORTHBOUND'} SIDE</h2>
        {rest.length === 0 && <Empty here={here} dir={s.dir} fam="rest" windowMin={s.window} what="rest area on this side" />}
        {rest.map((a) => (
          <StopCard
            key={a.stop.name}
            a={a}
            sub={`Mile ${Math.round(a.stop.rm)}${a.stop.dir?.startsWith('both') ? ' · both sides' : ''}${a.stop.dir?.includes('check') ? ' · status unconfirmed' : ''}`}
          />
        ))}
      </section>
      {s.gas && (
        <section className="fam">
          <h2>GAS</h2>
          {gas.length === 0 && <Empty here={here} dir={s.dir} fam="gas" windowMin={s.window} what="gas" />}
          {gas.map((g, i) => {
            const a = g.items.find((x) => x.stop.kind === 'gas')!;
            return (
              <StopCard
                key={g.key}
                a={a}
                sub={`${exitText(a.stop)} · ${gasBrands(a.stop) || 'brands not listed'}`}
                warn={i === gas.length - 1 ? gapNote(a.stop, s.dir, 'gas exit') : null}
              />
            );
          })}
        </section>
      )}
    </>
  );
}

function tagLine(fam: Family, text: string) {
  return (
    <span className="tagline" key={fam + text}>
      <Tag fam={fam} />
      {text}
    </span>
  );
}

export function ByTime({ s, here }: { s: Settings; here: number }) {
  const list = stopsAhead(here, s.dir, s.window).filter((a) => s.gas || a.stop.kind !== 'gas');
  const groups = groupByExit(list);
  const lastCoffee = [...groups].reverse().find((g) => bestCoffee(g.items));
  const lastGas = [...groups].reverse().find((g) => g.items.some((i) => i.stop.kind === 'gas'));

  if (groups.length === 0)
    return <div className="empty">Nothing on the list in the next {s.window} min. Try 60 min, or All stops.</div>;

  return (
    <>
      {groups.map((g: Group) => {
        const c = bestCoffee(g.items);
        const r = g.items.find((i) => i.stop.kind === 'rest');
        const gas = g.items.find((i) => i.stop.kind === 'gas');
        const warns: string[] = [];
        if (c && g === lastCoffee) {
          const w = gapNote(c.stop, s.dir, 'coffee');
          if (w) warns.push(w);
        }
        if (gas && g === lastGas) {
          const w = gapNote(gas.stop, s.dir, 'gas exit');
          if (w) warns.push(w);
        }
        if (warns.length === 2) warns.splice(0, 2, warns[0] + ', no gas exit for ' + warns[1].replace(/^Then no gas exit for /, ''));
        const onlyGas = !c && !r && gas;
        const mapsStop = (c ?? r ?? gas)!.stop;
        if (onlyGas && !warns.length)
          return (
            <div className="card slim" key={g.key}>
              <Mins min={g.min} />
              <div className="body" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <b>{g.title.split(' · ')[0]}</b>
                {tagLine('gas', stopLabel(gas.stop))}
              </div>
              <MapsButton href={mapsStop.maps} label={g.title} />
            </div>
          );
        return (
          <div className="card" key={g.key}>
            <Mins min={g.min} />
            <div className="body">
              <span className="title">{g.title}</span>
              {c && tagLine('coffee', stopLabel(c.stop))}
              {r && tagLine('rest', `${stopLabel(r.stop).replace(' rest area', '')}${r.stop.dir?.startsWith('both') ? ' · both sides' : ''}`)}
              {gas && tagLine('gas', stopLabel(gas.stop))}
              {warns.map((w) => (
                <span className="warnline" key={w}>{w}</span>
              ))}
            </div>
            <MapsButton href={mapsStop.maps} label={g.title} />
          </div>
        );
      })}
    </>
  );
}

export function NextHour({ s, set, here }: { s: Settings; set: (p: Partial<Settings>) => void; here: number }) {
  const count = stopsAhead(here, s.dir, s.window).length;
  return (
    <>
      <NextHourControls s={s} set={set} here={here} />
      <SwapBar s={s} here={here} />
      <Branches s={s} here={here} />
      {s.view === 'type' ? <ByType s={s} here={here} /> : <ByTime s={s} here={here} />}
      <a className="alllink" href="#/all">
        All stops in the next {s.window === 60 ? 'hour' : '30 min'} ({count})
      </a>
    </>
  );
}
