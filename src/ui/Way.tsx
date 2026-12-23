import type { CSSProperties } from "react";

/** The way of an order: the box rides from the first stop to the last. `at` is the stop it has reached, -1 for none. */
export function Way({ at, stops, notes = [] }: { at: number; stops: string[]; notes?: string[] }) {
  return (
    <div className="way" style={{ "--p": Math.max(0, at) / (stops.length - 1) } as CSSProperties}>
      <div className="way-line" aria-hidden="true">
        <i />
        <span className="way-box">
          <svg width="66" height="66" viewBox="0 0 46 46" fill="none">
            <path d="M7 13h32v25.5H7z" fill="#ff6a13" />
            <path d="M5 9v31.5h36V9" stroke="currentColor" strokeWidth="4" />
          </svg>
        </span>
      </div>
      <ol>
        {stops.map((s, i) => (
          <li key={s} data-on={i <= at} aria-current={i === at ? "step" : undefined} style={{ "--i": i / (stops.length - 1) } as CSSProperties}>
            {s}
            {notes[i] && <small>{notes[i]}</small>}
          </li>
        ))}
      </ol>
    </div>
  );
}
