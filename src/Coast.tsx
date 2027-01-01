import { useState } from 'react';
import { coast, coastAhead, coastFamily, coastMinAt, COAST_MI, type CoastAhead } from './coast';
import { fmtClock, fmtDur, GAP_WARN_MI, nowMinOfDay, withStops, type Family } from './model';
import { useStored } from './state';
import { MapsButton, Seg, Tag } from './ui';

function label(a: CoastAhead) {
  const s = a.stop;
  if (s.kind === 'rest') return s.name;
  if (s.kind === 'starbucks') return 'Starbucks';
  return s.name;
}

function detail(a: CoastAhead) {
  const s = a.stop;
  return [s.exit && `Exit ${s.exit}`, s.dt, s.off >= 0.15 && `${s.off.toFixed(1)} mi off`, s.kind === 'gas' && s.brand, s.hours, s.note].filter(Boolean).join(' · ');
}

export function Coast({ gpsMi }: { gpsMi: number | null }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [chosen, setWin] = useState<60 | 120 | 9999 | null>(null);
  // The next two hours once we are on the road; the whole route when planning.
  const win = chosen ?? (gpsMi != null ? 120 : 9999);
  const [show, setShow] = useStored<'all' | Family>('coastShow', 'all');
  const cc = coast.towns.find((t) => t.name === 'Crescent City')!;
  // The drive down the coast is done, so start from Crescent City without a location.
  const here = picked ?? gpsMi ?? cc.mi;
  const list = coastAhead(here, win, show);
  const target = here < cc.mi - 1 ? cc : { name: 'Grants Pass', mi: COAST_MI };
  const left = withStops(coastMinAt(target.mi) - coastMinAt(here));

  // Keep the driving order, with a heading each time the town changes.
  const groups: { town: string; min: number; items: CoastAhead[] }[] = [];
  for (const a of list) {
    const g = groups[groups.length - 1];
    if (g && g.town === a.stop.town) g.items.push(a);
    else groups.push({ town: a.stop.town, min: a.min, items: [a] });
  }

  return (
    <>
      <label className="field">
        Starting from
        <select value={picked ?? ''} onChange={(e) => setPicked(e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">{gpsMi != null ? 'My location' : 'Crescent City (no location on this route)'}</option>
          {coast.towns.slice(0, -1).map((t) => (
            <option key={t.name} value={t.mi}>{t.name}</option>
          ))}
        </select>
      </label>
      <Seg label="How far ahead" value={win} onChange={setWin} options={[{ v: 60, label: '1 hour' }, { v: 120, label: '2 hours' }, { v: 9999, label: 'Whole route' }]} />
      <div className="chips" role="group" aria-label="Show">
        {(['all', 'coffee', 'rest', 'gas'] as const).map((f) => (
          <button key={f} aria-pressed={show === f} onClick={() => setShow(f)}>{f[0].toUpperCase() + f.slice(1)}</button>
        ))}
      </div>
      <div className="banner info">
        {target.name}: {Math.round(target.mi - here)} mi, about <b>{fmtDur(left)}</b> with stops. Leaving now, there about {fmtClock(nowMinOfDay() + left)}
      </div>
      <details className="branch" open={gpsMi == null}>
        <summary><b>Check the roads first</b> · as of {coast.roads.checked}</summary>
        <ul style={{ margin: '8px 0', paddingLeft: 20, fontSize: 14 }}>
          {coast.roads.items.map((x) => <li key={x}>{x}</li>)}
        </ul>
        <div className="links">
          {coast.roads.links.map((l) => (
            <a key={l.url} className="btn ghost" href={l.url} target="_blank" rel="noopener">{l.label}</a>
          ))}
        </div>
      </details>
      <details className="branch">
        <summary><b>{coast.choice.title}</b></summary>
        <ol style={{ margin: '8px 0', paddingLeft: 20, fontSize: 14 }}>
          {coast.choice.rules.map((x) => <li key={x}>{x}</li>)}
        </ol>
      </details>
      {groups.length === 0 && <div className="empty">Nothing of this kind in that time. Try a longer distance ahead.</div>}
      {groups.map((g) => (
        <div className="exitgroup coast" key={g.town + g.items[0].stop.mi}>
          <h3>
            <b style={{ width: 'auto', whiteSpace: 'nowrap' }}>{fmtDur(g.min)}</b>
            <span>{g.town}</span>
          </h3>
          {g.items.map((a, i) => (
            <div className="listrow" key={`${a.stop.kind}${a.stop.lat},${a.stop.lon}`}>
              <span className="k"><Tag fam={coastFamily(a.stop)} /></span>
              <span className="t">
                <b>{label(a)}</b>
                <span>{detail(a)}</span>
                {a.gap >= GAP_WARN_MI && !g.items.slice(i + 1).some((b) => coastFamily(b.stop) === coastFamily(a.stop)) && <span style={{ color: 'var(--warn)' }}>then none for {Math.round(a.gap)} mi</span>}
              </span>
              <MapsButton href={a.stop.maps} label={label(a)} />
            </div>
          ))}
        </div>
      ))}
      <p className="foot">Times are drive time from where you start, without stops. {coast.note}</p>
    </>
  );
}
