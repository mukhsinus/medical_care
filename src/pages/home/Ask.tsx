import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { paint, productName, sizeName, variantId, variantLabel, variants } from "@/lib/catalog";
import { money } from "@/lib/format";
import type { Guess, OrderLine } from "@/lib/parse";
import { box } from "@/state/box";
import { useLang } from "@/state/lang";
import { priceOf, useShop } from "@/state/shop";
import { calmMotion } from "@/ui/CrateView";
import { openQuick } from "@/ui/quick";

const SHOWN = 3;

/** The headline is the search field: an order can be typed right into it. */
export function Ask({ text, setText, lines }: { text: string; setText: (s: string) => void; lines: OrderLine[] }) {
  const { t, lang } = useLang();
  const shop = useShop();
  const line = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLLabelElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const narrow = useRef<HTMLSpanElement>(null);
  const wide = useRef<HTMLSpanElement>(null);
  const timer = useRef(0);
  const [swaps, setSwaps] = useState<Record<string, string>>({});

  /* the letters get narrower as the order gets longer, so the line always fits */
  useLayoutEffect(() => {
    const fit = () => {
      const width = line.current!.clientWidth;
      const height = line.current!.clientHeight;
      const full = height * 0.92;
      const lo = (narrow.current!.offsetWidth * full) / 100;
      const hi = (wide.current!.offsetWidth * full) / 100;
      let stretch = hi > lo ? 75 + ((width * 0.985 - lo) / (hi - lo)) * 75 : 100;
      let size = full;
      if (stretch > 132) stretch = 132;
      if (stretch < 75) {
        stretch = 75;
        size = Math.max(height * 0.3, ((width * 0.985) / narrow.current!.offsetWidth) * 100);
      }
      for (const el of text ? [input.current!] : [input.current!, title.current!]) {
        el.style.fontSize = `${Math.round(size)}px`;
        el.style.fontStretch = `${Math.round(stretch)}%`;
      }
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(line.current!);
    void document.fonts?.ready.then(() => line.current && fit());
    return () => watch.disconnect();
  }, [text, t]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const type = (value: string) => {
    clearTimeout(timer.current);
    setText(value);
  };
  /** An example types itself, letter by letter. */
  const play = (value: string) => {
    clearTimeout(timer.current);
    if (matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
    if (calmMotion()) return setText(value);
    let i = 0;
    const next = () => {
      setText(value.slice(0, ++i));
      if (i < value.length) timer.current = window.setTimeout(next, value[i - 1] === " " ? 90 : 34);
    };
    next();
  };

  const found = lines.filter((l) => l.sure);
  const lost = lines.filter((l) => !l.sure && l.raw.length > 2);
  const chosen = found.map((l): Guess => {
    const g = l.guesses[0];
    const swap = swaps[l.raw];
    return swap && variants.get(swap)?.product === g.product ? { ...g, id: swap } : g;
  });
  const sum = chosen.reduce((a, g) => a + priceOf(variants.get(g.id)!, shop) * g.quantity, 0);
  const addAll = () => {
    const all: Record<string, number> = {};
    for (const g of chosen) all[g.id] = (all[g.id] ?? 0) + g.quantity;
    box.addAll(all, t.undo.added(t.lines(chosen.length)));
    type("");
    setSwaps({});
  };

  return (
    <section className="ask">
      <div className="ask-line" ref={line}>
        {!text && <span className="ask-caret" aria-hidden="true" />}
        <h1 className="ask-h1">
          <label htmlFor="ask" ref={title} style={{ opacity: text ? 0 : 1 }}>
            {t.ask.title}
          </label>
        </h1>
        <input
          id="ask"
          className="ask-in"
          ref={input}
          type="text"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          aria-describedby="ask-hint"
          value={text}
          onChange={(e) => type(e.target.value)}
          onPaste={(e) => {
            // a list from a spreadsheet does not fit in one line
            const pasted = e.clipboardData.getData("text/plain");
            if (!/\S[\t\n]+\S/.test(pasted.trim())) return;
            e.preventDefault();
            openQuick(pasted);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && found.length) addAll();
            if (e.key === "Escape") type("");
          }}
        />
        <span className="ask-measure" aria-hidden="true">
          <span ref={narrow} style={{ fontStretch: "75%" }}>
            {text || t.ask.title}
          </span>
          <span ref={wide} style={{ fontStretch: "150%" }}>
            {text || t.ask.title}
          </span>
        </span>
      </div>

      <div className="ask-row" id="ask-hint">
        {!text ? (
          <>
            <span className="ask-hint">{t.ask.hint}</span>
            <div className="ask-chips">
              {t.ask.examples.map((s) => (
                <button key={s} className="chip" type="button" onClick={() => play(s)}>
                  {s}
                </button>
              ))}
              <button className="chip chip-list" type="button" onClick={() => openQuick("", { pick: true })}>
                {t.ask.list}
              </button>
            </div>
          </>
        ) : (
          <>
            {chosen.slice(0, SHOWN).map((g, i) => (
              <Pick key={found[i].raw + i} guess={g} set={(id) => setSwaps((s) => ({ ...s, [found[i].raw]: id }))} />
            ))}
            {chosen.length > SHOWN && (
              <button className="text-btn" type="button" onClick={() => openQuick(text)}>
                {t.ask.more(chosen.length - SHOWN)}
              </button>
            )}
            {!found.length && lost.length > 0 && (
              <>
                <span className="ask-none">{t.ask.nothing}</span>
                <a className="go u" href="https://t.me/medicareuz">
                  {t.ask.telegram}
                </a>
              </>
            )}
            <button className="chip" type="button" onClick={() => type("")}>
              {t.ask.clear}
            </button>
            {found.length > 0 && (
              <button className="pill small dark ask-all" type="button" onClick={addAll}>
                {t.ask.all(money(sum, lang))}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** What the shop has understood. A size that was not named can be chosen right here. */
function Pick({ guess, set }: { guess: Guess; set: (id: string) => void }) {
  const { t, lang } = useLang();
  const v = variants.get(guess.id)!;
  const p = guess.product;
  return (
    <span className="pick">
      <i style={{ background: paint(v).bg }} />
      <span>
        {productName(p, lang)}
        {guess.sizeOpen ? (
          <>
            {", "}
            <select aria-label={t.ask.pick} value={v.size!.key} onChange={(e) => set(variantId(p, e.target.value, v.colour))}>
              {p.sizes!.map((z) => (
                <option key={z.key} value={z.key}>
                  {sizeName(z, lang)}
                </option>
              ))}
            </select>
          </>
        ) : (
          variantLabel(v, lang) && `, ${variantLabel(v, lang)}`
        )}
        {`, ${t.count(guess.quantity, p.unit)}`}
      </span>
    </span>
  );
}
