import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { calmMotion } from "./CrateView";

/** Where the last press was: the new colour spreads from under the finger. */
let press = { x: 0, y: 0, at: 0 };
window.addEventListener("pointerdown", (e) => (press = { x: e.clientX, y: e.clientY, at: performance.now() }), { capture: true, passive: true });

/** Fills its parent with a layer; a new value floods over the old one in a growing circle. */
export function Flood({ value, layer }: { value: string; layer: (value: string) => ReactNode }) {
  const [shown, setShown] = useState({ now: value, before: "" });
  const top = useRef<HTMLDivElement>(null);
  if (shown.now !== value) setShown({ now: value, before: shown.now });

  useLayoutEffect(() => {
    const el = top.current;
    if (!shown.before || !el || calmMotion()) return;
    const box = el.getBoundingClientRect();
    const fresh = performance.now() - press.at < 800;
    const at = fresh ? `${Math.round(press.x - box.left)}px ${Math.round(press.y - box.top)}px` : "30% 70%";
    const run = el.animate([{ clipPath: `circle(0% at ${at})` }, { clipPath: `circle(150% at ${at})` }], {
      duration: 950,
      easing: "cubic-bezier(.6,.05,.2,1)",
    });
    return () => run.cancel();
  }, [shown]);

  return (
    <>
      {shown.before && (
        <div className="flood-layer" aria-hidden="true" key={`${shown.before}-old`}>
          {layer(shown.before)}
        </div>
      )}
      <div className="flood-layer" aria-hidden="true" ref={top} key={shown.now}>
        {layer(shown.now)}
      </div>
    </>
  );
}
