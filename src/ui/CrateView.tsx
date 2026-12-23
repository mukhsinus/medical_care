import { useEffect, useRef } from "react";
import { spriteOf } from "@/lib/art";
import { variants } from "@/lib/catalog";
import { Crate } from "@/lib/crate";
import type { Pile } from "@/lib/crate";
import { fmt } from "@/lib/format";
import { useLines, useTotals } from "@/state/box";
import type { Lines } from "@/state/box";
import { useLang } from "@/state/lang";
import { priceById } from "@/state/shop";

export const calmMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const MOST = 34;

/** The height of the heap follows the sum: an expensive line gets more things in the box. */
function pilesOf(lines: Lines, sum: number): Pile[] {
  const unit = Math.max(23_000, sum / 26);
  const list = Object.entries(lines)
    .map(([key, n]) => ({ key, cost: priceById(key) * n }))
    .sort((a, b) => b.cost - a.cost);
  const piles: Pile[] = [];
  let left = MOST;
  for (const { key, cost } of list) {
    const count = Math.min(left, Math.max(1, Math.round(cost / unit)));
    if (count <= 0) break;
    left -= count;
    piles.push({ key, sprite: spriteOf(variants.get(key)!), count });
  }
  return piles;
}

export function CrateView() {
  const { t } = useLang();
  const lines = useLines();
  const { sum, min, ok } = useTotals();
  const root = useRef<HTMLDivElement>(null);
  const heap = useRef<HTMLDivElement>(null);
  const crate = useRef<Crate>(null);
  const latest = useRef({ lines, sum });

  useEffect(() => {
    latest.current = { lines, sum };
    crate.current?.set(pilesOf(lines, sum));
  }, [lines, sum]);

  // the heap is counted when the box comes near the screen
  useEffect(() => {
    const start = () => {
      crate.current = new Crate(heap.current!, calmMotion());
      crate.current.set(pilesOf(latest.current.lines, latest.current.sum));
    };
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        start();
      },
      { rootMargin: "300px" },
    );
    seen.observe(root.current!);
    return () => {
      seen.disconnect();
      crate.current?.destroy();
      crate.current = null;
    };
  }, []);

  const step = min / 5;
  return (
    <div className="crate" ref={root} role="img" aria-label={t.box.crate} onClick={() => crate.current?.shake()}>
      <div className="crate-heap" ref={heap} />
      <div className="crate-walls" />
      <div className="crate-line" data-ok={ok} />
      {min > 0 &&
        [1, 2, 3, 4, 5, 7].map((i) => (
          <span key={i} className="crate-tick" data-min={i === 5 ? (ok ? "ok" : "left") : undefined} style={{ bottom: `${(i / 5) * 66}%` }}>
            {fmt(step * i)}
          </span>
        ))}
    </div>
  );
}
