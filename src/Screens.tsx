import { useState } from 'react';
import { plan, stops, stopsFile, TOTAL_RM, type Dir } from './data';
import {
  family,
  fmtClock,
  fmtHours,
  gapAfter,
  GAP_WARN_MI,
  gasBrands,
  groupByExit,
  nowMinOfDay,
  parseHHMM,
  returnPlan,
  describeWhere,
  estimateJoinMin,
  HOME_MAX_RM,
  type Home,
  southboundDay,
  stopLabel,
  stopsAhead,
  type Family,
} from './model';
import { useStored, type Position, type Settings } from './state';
import { Seg, Tag } from './ui';

// ---------- All stops ----------

export function AllStops({ s, here }: { s: Settings; here: number }) {
  const [filter, setFilter] = useState<'all' | Family>('all');
  const list = stopsAhead(here, s.dir, s.window);
  const n = (f: Family) => list.filter((a) => family(a.stop) === f).length;
  const shown = list.filter((a) => filter === 'all' || family(a.stop) === filter);
  const groups = groupByExit(shown);
  return (
    <>
      <div className="row">
        <a className="btn ghost" href="#/next" aria-label="Back to next hour">‹ Back</a>
        <div>
          <h1 style={{ fontSize: 20 }}>All stops · next {s.window === 60 ? 'hour' : '30 min'}</h1>
          <span style={{ fontSize: 14, color: 'var(--dim)' }}>
            {list.length} stops at {groupByExit(list).length} exits · {s.dir === 'SB' ? 'southbound' : 'northbound'} side
          </span>
        </div>
      </div>
      <div className="chips" role="group" aria-label="Show">
        {(['all', 'coffee', 'gas', 'rest'] as const).map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : `${f[0].toUpperCase()}${f.slice(1)} ${n(f)}`}
          </button>
        ))}
      </div>
      {groups.length === 0 && <div className="empty">Nothing of this kind in the next {s.window} min.</div>}
      {groups.map((g) => (
        <div className="exitgroup" key={g.key}>
          <h3>
            <b>{Math.round(g.min)} min</b>
            <span>{g.title}</span>
          </h3>
          {g.items.map((a) => {
            const st = a.stop;
            const fam = family(st);
            const bits: string[] = [];
            if (fam === 'gas') bits.push(gasBrands(st) || 'brands not listed');
            if (st.dt) bits.push(st.dt);
            bits.push(`${st.off.toFixed(1)} mi off`);
            if (st.hours) bits.push(st.hours);
            if (st.kind === 'rest' && st.dir) bits.push(st.dir.startsWith('both') ? 'both sides' : `${st.dir}`);
            const gap = gapAfter(st, s.dir);
            return (
              <a className="listrow" key={`${st.lat},${st.lon},${st.kind}`} href={st.maps} target="_blank" rel="noopener">
                <span className="k"><Tag fam={fam} /></span>
                <span className="t">
                  <b>{stopLabel(st)}</b>
                  <span>{bits.join(' · ')}</span>
                  {gap >= GAP_WARN_MI && <span style={{ color: 'var(--warn)' }}>then none for {Math.round(gap)} mi</span>}
                </span>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7cc0f2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8-8-2z" /></svg>
              </a>
            );
          })}
        </div>
      ))}
    </>
  );
}

// ---------- Day plan (southbound) ----------

function HomeStart({ home, setHome, pos }: { home: Home | null; setHome: (h: Home | null) => void; pos: Position | null }) {
  const fresh = pos?.source === 'gps' && Date.now() - pos.at < 5 * 60000;
  if (home)
    return (
      <div className="branch">
        <h3>Starting from your house</h3>
        <span style={{ fontSize: 14, color: 'var(--dim)' }}>You get on I-5 {describeWhere(home.rm, 'SB')}.</span>
        <label className="row" style={{ fontSize: 15 }}>
          Minutes from home to I-5
          <select value={home.joinMin} onChange={(e) => setHome({ ...home, joinMin: Number(e.target.value) })}>
            {Array.from({ length: 60 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
        <button className="btn ghost" onClick={() => setHome(null)}>Clear, start from downtown</button>
      </div>
    );
  return (
    <div className="branch">
      <h3>Leaving from your house?</h3>
      {fresh && pos.rm <= HOME_MAX_RM ? (
        <button className="btn amber" onClick={() => setHome({ rm: pos.rm, joinMin: Math.min(60, estimateJoinMin(pos.offMi)) })}>
          I'm at home: start from here
        </button>
      ) : (
        <span style={{ fontSize: 15 }}>Open this screen at home, with location on, to set it.</span>
      )}
      <span style={{ fontSize: 13, color: 'var(--dim)' }}>Saved on this phone only. Your address isn't stored.</span>
    </div>
  );
}

export function DayPlan({ s, set, home, setHome, pos }: { s: Settings; set: (p: Partial<Settings>) => void; home: Home | null; setHome: (h: Home | null) => void; pos: Position | null }) {
  const [day, setDay] = useStored('tripDay', plan.defaultTripDay);
  const [leave, setLeave] = useStored('leave', parseHHMM(plan.defaultLeave));
  const d = plan.tripDays.find((x) => x.date === day) ?? plan.tripDays[0];
  const rows = southboundDay(leave, d.weekend, s.shiftSet, home);
  const arrive = rows[rows.length - 1];
  return (
    <>
      <h1 style={{ fontSize: 20 }}>{d.label} · {home ? 'Home' : 'Seattle'} to Turlock</h1>
      {plan.tripDays.length > 1 && <Seg label="Day" value={d.date} onChange={setDay} options={plan.tripDays.map((t) => ({ v: t.date, label: t.label }))} />}
      <label className="field">
        Leave {home ? 'home' : 'Seattle'} at <b style={{ fontSize: 20, color: 'var(--text)' }}>{fmtClock(leave)}</b>
        <input type="range" min={120} max={480} step={15} value={leave} onChange={(e) => setLeave(Number(e.target.value))} />
      </label>
      <div className="banner info">
        Arrive Turlock about <b>{fmtClock(arrive.time)}</b> · {fmtHours(arrive.time - leave)} with stops
      </div>
      <div className="row">
        <span style={{ color: 'var(--dim)', fontSize: 14 }}>Shifts</span>
        <Seg label="Shift length" value={s.shiftSet} onChange={(v) => set({ shiftSet: v })} options={[{ v: 'long', label: plan.shifts.long.label }, { v: 'short', label: plan.shifts.short.label }]} />
      </div>
      <HomeStart home={home} setHome={setHome} pos={pos} />
      <div className="timeline">
        {rows.map((r, i) => (
          <div style={{ display: 'contents' }} key={i}>
            <span className="tm">{fmtClock(r.time, false)}</span>
            <span className={`rail ${r.driver}`} />
            <span className={`tx ${r.kind}`}>
              {r.name} {r.note && <span>· {r.note}</span>}
            </span>
          </div>
        ))}
      </div>
      <p className="foot">Rail colour is the driver: amber A, blue B. Times are planning estimates with {plan.timing.stopMinutesPerDrivingHour} min of stops per driving hour; Google Maps has the live numbers.</p>
    </>
  );
}

// ---------- Tonight (return planner) ----------

export function Tonight({ here, dir, home }: { here: number; dir: Dir; home: Home | null }) {
  const [useNow, setUseNow] = useState(dir === 'NB');
  const [leaveStr, setLeaveStr] = useStored('returnLeave', plan.return.defaultLeave);
  const startRm = dir === 'NB' && useNow ? here : TOTAL_RM;
  const start = useNow ? nowMinOfDay() : parseHHMM(leaveStr);
  const { nights, best, coast, through } = returnPlan(startRm, start, home);
  return (
    <>
      <h1 style={{ fontSize: 20 }}>Heading home · {plan.return.label}</h1>
      <Seg label="Start time" value={useNow ? 'now' : 'set'} onChange={(v) => setUseNow(v === 'now')} options={[{ v: 'now', label: 'Leaving now' }, { v: 'set', label: 'Set a time' }]} />
      {!useNow && (
        <label className="field">
          Leave Turlock at
          <input type="time" value={leaveStr} onChange={(e) => setLeaveStr(e.target.value)} />
        </label>
      )}
      <div className="banner info">
        {useNow && dir === 'NB' ? `From here, ${Math.round(startRm)} mi from Seattle` : 'From Turlock'} · starting {fmtClock(start)} · {plan.return.homeLabel} assumes leaving at {fmtClock(parseHHMM(plan.return.day2Leave))}
      </div>
      <div className="branch">
        <h3>Check the pass before choosing a side</h3>
        <div className="links">
          {plan.passLinks.map((l) => (
            <a key={l.url} className="btn ghost" href={l.url} target="_blank" rel="noopener">{l.label}</a>
          ))}
        </div>
      </div>
      <section className="fam">
        <h2>OVERNIGHT ON I-5</h2>
        {nights.length === 0 && <div className="empty">No planned overnight towns left ahead.</div>}
        {nights.map((n) => (
          <a key={n.town} className={`night ${best && n.town === best.town ? 'best' : ''}`} href={`#/hotels/${encodeURIComponent(n.town)}`}>
            <span className="when">
              {fmtClock(n.arrive)}
              <small>{fmtHours(n.d1)} today</small>
            </span>
            <span>
              <b>{n.town}</b>
              <br />
              <span style={{ fontSize: 14, color: 'var(--dim)' }}>
                {n.side} · day 2 {fmtHours(n.d2)}
                {best && n.town === best.town ? ' · even split' : ''}
                <br />
                Home {plan.return.homeLabel} about {fmtClock(n.home)}
                {n.passAt != null && (
                  <span style={{ color: n.passDark ? 'var(--red)' : undefined }}>
                    {' '}· over the pass {n.rm < plan.daylight.summitRm ? 'today' : 'next day'} {fmtClock(n.passAt)}{n.passDark ? ', dark' : ''}
                  </span>
                )}
              </span>
            </span>
            <span style={{ color: 'var(--dim)' }}>›</span>
          </a>
        ))}
      </section>
      <section className="fam">
        <h2>COAST, TWO DAYS</h2>
        {coast.map((c) => (
          <a className="night" key={c.name} href={`#/hotels/${encodeURIComponent(c.town)}`}>
            <span className="when">
              {fmtClock(c.arrive)}
              <small>{fmtHours(c.d1)} today</small>
            </span>
            <span>
              <b>{c.name}</b>
              <br />
              <span style={{ fontSize: 14, color: 'var(--dim)' }}>
                Night in {c.night} · day 2 {fmtHours(c.d2)} · home about {fmtClock(c.home)}
                <br />
                {c.note}
              </span>
            </span>
            <span style={{ color: 'var(--dim)' }}>›</span>
          </a>
        ))}
      </section>
      <div className="empty">
        Drive straight through: home about <b>{fmtClock(through)}</b> ({fmtHours(through - start)}). Not recommended.
      </div>
    </>
  );
}

// ---------- Hotels ----------

export function Hotels({ town }: { town: string }) {
  const [saved, setSaved] = useStored<string>('booking', '');
  const [draft, setDraft] = useState(saved);
  const list = plan.hotels.filter((h) => h.town === town);
  const towns = [...new Set([...plan.return.overnights, ...plan.return.coast].map((o) => o.town))];
  const q = (s: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s)}`;
  return (
    <>
      <div className="row">
        <a className="btn ghost" href="#/tonight">‹ Back</a>
        <h1 style={{ fontSize: 20 }}>{town} · {plan.return.label}</h1>
      </div>
      <div className="placelist">
        {towns.map((t) => (
          <button key={t} aria-pressed={t === town} onClick={() => (location.hash = `/hotels/${encodeURIComponent(t)}`)}>{t}</button>
        ))}
      </div>
      {list.length === 0 && (
        <div className="empty">
          No hotels researched for {town} yet. <a href={q(`hotels ${town} CA OR near I-5`)} target="_blank" rel="noopener">Hotels near I-5 in Google Maps</a>
        </div>
      )}
      {list.map((h) => (
        <div className="card" key={h.name}>
          <div className="body">
            <span className="title">{h.name}</span>
            <span className="sub">
              {[h.exit && `Exit ${h.exit}`, h.rate, h.score && `rated ${h.score.toFixed(1)}`].filter(Boolean).join(' · ')}
            </span>
            {h.cancelBy && <span className="warnline">Free cancel through {h.cancelBy}</span>}
            <span className="row" style={{ marginTop: 4 }}>
              <a className="btn" href={q(h.query)} target="_blank" rel="noopener">Call · map</a>
              {h.book && <a className="btn ghost" href={h.book} target="_blank" rel="noopener">Rooms for {plan.return.label}</a>}
            </span>
          </div>
        </div>
      ))}
      <p className="foot">Rooms for {plan.return.label} seen on Booking.com on {plan.hotelsChecked}, two adults, before tax. The lowest price may have an earlier cancel date; check the rate you pick. Google Maps shows the phone number.</p>
      <section className="fam">
        <h2>BOOKED ONE? SAVE IT ON THIS PHONE</h2>
        <textarea rows={3} value={draft} placeholder="Hotel, exit, confirmation number" onChange={(e) => setDraft(e.target.value)} />
        <div className="row">
          <button className="btn amber" onClick={() => setSaved(draft)}>Save on this phone</button>
          {saved && <span style={{ fontSize: 13, color: 'var(--dim)' }}>Saved. Stays on this phone only.</span>}
        </div>
      </section>
    </>
  );
}

// ---------- Where / setup ----------

export function Where({
  s,
  set,
  manual,
  setManual,
  status,
  retry,
}: {
  s: Settings;
  set: (p: Partial<Settings>) => void;
  manual: number | null;
  setManual: (v: number | null) => void;
  status: string;
  retry: () => void;
}) {
  return (
    <>
      <h1 style={{ fontSize: 20 }}>Where are we?</h1>
      <Seg label="Direction" value={s.dir} onChange={(v) => set({ dir: v })} options={[{ v: 'SB', label: 'To Turlock' }, { v: 'NB', label: 'Heading home' }]} />
      <div className="banner info">
        Location: <b>{status}</b>. The app follows your location while it is open, and pauses when it is in the background.
        {(status === 'off' || status.startsWith('denied')) && ' On iPhone: Settings → Privacy → Location Services → Safari Websites → While Using.'}
      </div>
      <button className="btn ghost" onClick={retry}>Try location again</button>
      <section className="fam">
        <h2>NO SIGNAL? PICK THE NEAREST TOWN</h2>
        <div className="placelist">
          {plan.places.map((p) => (
            <button key={p.name} aria-pressed={manual === p.rm} onClick={() => setManual(p.rm)}>{p.name}</button>
          ))}
        </div>
        {manual != null && (
          <button className="btn ghost" onClick={() => setManual(null)}>Clear the picked town (use GPS)</button>
        )}
        <p className="foot" style={{ textAlign: 'left' }}>A picked town is used only when GPS has no fix newer than 10 minutes.</p>
      </section>
      <section className="fam">
        <h2>BACKUP</h2>
        <a className="btn ghost" href="#/print">Printable stop list</a>
      </section>
      <section className="fam">
        <h2>THIS VERSION</h2>
        <div className="empty">
          Plan {plan.version}, updated {plan.updated.slice(0, 16).replace('T', ' ')}.<br />
          Stops researched {stopsFile.meta.generated} ({stops.length} stops).<br />
          App built {__BUILD_TIME__.slice(0, 16).replace('T', ' ')} UTC.
        </div>
      </section>
    </>
  );
}

// ---------- Printable backup ----------

export function Print() {
  const cps = plan.timing.checkpoints;
  return (
    <div className="print">
      <div className="row noprint">
        <a className="btn ghost" href="#/where">‹ Back</a>
        <button className="btn amber" onClick={() => print()}>Print</button>
      </div>
      <h1 style={{ fontSize: 18, margin: '8px 0' }}>Seattle → Turlock · stops by segment (southbound miles)</h1>
      <table>
        <thead>
          <tr><th>Segment</th><th>Coffee</th><th>Rest</th><th>Gas</th></tr>
        </thead>
        <tbody>
          {cps.slice(1).map((c, i) => {
            const a = cps[i].rm, b = c.rm;
            const seg = stops.filter((x) => x.rm > a && x.rm <= b);
            const ex = (f: Family) => [...new Set(seg.filter((x) => family(x) === f).map((x) => (f === 'rest' ? `${stopLabel(x).replace(' rest area', '')}${x.dir ? ` (${x.dir})` : ''}` : x.exit ? `${x.exit}${x.dt ? '*' : ''}` : `mi ${Math.round(x.rm)}`)))].join(', ');
            return (
              <tr key={c.name}>
                <td>{cps[i].name} → {c.name}<br />mi {a}–{b}</td>
                <td>{ex('coffee')}</td>
                <td>{ex('rest')}</td>
                <td>{ex('gas')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="foot" style={{ textAlign: 'left' }}>
        Coffee and gas are exit numbers; * = drive-through. Swaps (3–4 h): {plan.shifts.long.SB.map((x) => x.name).join(' → ')}. Plan {plan.version}.
      </p>
    </div>
  );
}
