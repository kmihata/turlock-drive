import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dir } from './data';
import { projectToRoute } from './model';

// ---------- settings saved on this phone ----------

export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`turlock:${key}`);
      return raw == null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (nv: T) => {
      setV(nv);
      try {
        localStorage.setItem(`turlock:${key}`, JSON.stringify(nv));
      } catch {
        /* private mode: keep it in memory */
      }
    },
    [key],
  );
  return [v, set];
}

/** Once per phone: turn a saved southbound setting around for the drive home. */
export function startHomeward() {
  try {
    if (localStorage.getItem('turlock:homeward')) return;
    const raw = localStorage.getItem('turlock:settings');
    if (raw) localStorage.setItem('turlock:settings', JSON.stringify({ ...JSON.parse(raw), dir: 'NB' }));
    localStorage.setItem('turlock:homeward', '1');
  } catch {
    /* private mode: the default is already northbound */
  }
}

// ---------- location: continuous while the app is open ----------

export type LocStatus = 'live' | 'stale' | 'waiting' | 'denied' | 'unavailable' | 'manual';

export interface Position {
  rm: number;
  offMi: number;
  at: number; // ms
  accuracy?: number;
  lat?: number;
  lon?: number;
  source: 'gps' | 'manual';
}

export function useLocation(manual: number | null) {
  const [fix, setFix] = useState<Position | null>(null);
  const [err, setErr] = useState<'denied' | 'unavailable' | null>(null);
  const [now, setNow] = useState(Date.now());
  const watchId = useRef<number | null>(null);

  const start = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setErr('unavailable');
      return;
    }
    if (watchId.current != null) return;
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        const { rm, offMi } = projectToRoute(p.coords.latitude, p.coords.longitude);
        setErr(null);
        setFix({ rm, offMi, at: p.timestamp || Date.now(), accuracy: p.coords.accuracy, lat: p.coords.latitude, lon: p.coords.longitude, source: 'gps' });
      },
      (e) => setErr(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 },
    );
  }, []);

  const stop = useCallback(() => {
    if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
  }, []);

  useEffect(() => {
    // iOS pauses location in the background anyway; stop and restart on visibility.
    const onVis = () => (document.visibilityState === 'visible' ? start() : stop());
    start();
    document.addEventListener('visibilitychange', onVis);
    const tick = setInterval(() => setNow(Date.now()), 5000);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(tick);
      stop();
    };
  }, [start, stop]);

  const ageMin = fix ? (now - fix.at) / 60000 : Infinity;

  let pos: Position | null = null;
  let status: LocStatus;
  if (manual != null && (!fix || ageMin > 10)) {
    pos = { rm: manual, offMi: 0, at: now, source: 'manual' };
    status = 'manual';
  } else if (fix) {
    pos = fix;
    status = ageMin <= 2 ? 'live' : 'stale';
  } else {
    status = err ?? 'waiting';
  }
  return { pos, status, ageMin, err, now, retry: () => { stop(); start(); } };
}

export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false);
    addEventListener('online', up);
    addEventListener('offline', down);
    return () => {
      removeEventListener('online', up);
      removeEventListener('offline', down);
    };
  }, []);
  return on;
}

// ---------- hash routing ----------

export function useHashRoute(): [string, (r: string) => void] {
  const read = () => location.hash.replace(/^#\/?/, '') || 'next';
  const [r, setR] = useState(read);
  useEffect(() => {
    const on = () => {
      setR(read());
      window.scrollTo(0, 0);
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return [r, (nr: string) => { location.hash = `/${nr}`; }];
}

export interface Settings {
  dir: Dir;
  window: 30 | 60;
  view: 'type' | 'time';
  gas: boolean;
  shiftSet: 'long' | 'short';
}
