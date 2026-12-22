import type { ReactNode } from 'react';
import type { Family } from './model';

export function MapsButton({ href, label }: { href: string; label: string }) {
  return (
    <a className="maps" href={href} target="_blank" rel="noopener" aria-label={`Open ${label} in Google Maps`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7cc0f2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 11l18-8-8 18-2-8-8-2z" />
      </svg>
    </a>
  );
}

export function Tag({ fam }: { fam: Family }) {
  return <span className={`tag ${fam}`}>{fam.toUpperCase()}</span>;
}

export function Mins({ min }: { min: number }) {
  return (
    <span className="mins">
      {Math.max(0, Math.round(min))}
      <small>min</small>
    </span>
  );
}

export function Seg<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { v: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.v)} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span className="track">
        <span className="knob" />
      </span>
    </button>
  );
}
