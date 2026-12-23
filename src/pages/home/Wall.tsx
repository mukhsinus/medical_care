import { useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { renderTall, renderWide } from "@/lib/art";
import { inSection, LIGHT, sections, variantName, variants } from "@/lib/catalog";
import type { SectionKey, Variant } from "@/lib/catalog";
import { fmt, money } from "@/lib/format";
import { stepOf } from "@/lib/goods";
import type { OrderLine } from "@/lib/parse";
import { box, useLines } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { priceOf, useShop } from "@/state/shop";
import { Arrow, Plus } from "@/ui/icons";

interface Row {
  v: Variant;
  /** The amount from the typed order; 0 when the column was just opened. */
  n: number;
}

/** 14 sections as coloured columns. They open under the mouse, and by themselves when an order is typed. */
export function Wall({ lines }: { lines: OrderLine[] }) {
  const { t } = useLang();
  const [open, setOpen] = useState<SectionKey[]>(["iv"]);
  const phone = () => matchMedia("(max-width: 760px)").matches;

  const hits = new Map<SectionKey, Row[]>();
  for (const l of lines)
    if (l.sure)
      for (const g of l.guesses.slice(0, 3)) {
        const rows = hits.get(g.product.section) ?? [];
        if (!rows.some((r) => r.v.id === g.id)) rows.push({ v: variants.get(g.id)!, n: g.quantity });
        hits.set(g.product.section, rows);
      }
  const typed = hits.size > 0;
  const wide = hits.size > 2 ? 4.4 : 5.4;

  const flex = sections.map((s) => (typed ? (hits.has(s.key) ? wide : 0.55) : open.includes(s.key) ? 3.25 : 1));
  const whole = flex.reduce((a, b) => a + b, 0);
  // on narrower screens the wall stands in two rows of seven
  const pairs = flex.slice(0, 7).map((x, i) => Math.max(x, flex[i + 7]));
  const half = pairs.reduce((a, b) => a + b, 0);

  return (
    <section className="wall" id="wall" aria-label={t.wall.aria} style={{ "--t": pairs.map((x) => `minmax(0,${x}fr)`).join(" ") } as CSSProperties}>
      {sections.map((s, i) => {
        const on = typed ? hits.has(s.key) : open.includes(s.key);
        const light = s.ink === LIGHT;
        const rows: Row[] = hits.get(s.key)?.slice(0, 3) ?? s.top.map((id) => ({ v: variants.get(id)!, n: 0 }));
        const enter = (e: PointerEvent) => {
          if (e.pointerType === "mouse" && !typed && !phone()) setOpen([s.key]);
        };
        // on a phone the columns lie one under another: the others stay as they are, or the
        // pressed one would slide away from under the finger
        const tap = () => setOpen((o) => (!phone() ? [s.key] : o.includes(s.key) ? o.filter((k) => k !== s.key) : [...o, s.key]));
        return (
          <div
            key={s.key}
            className="col"
            data-on={on}
            data-thin={typed && !on}
            onPointerEnter={enter}
            style={
              {
                "--f": flex[i],
                "--w": `${((100 * flex[i]) / whole).toFixed(3)}vw`,
                "--w2": `${((100 * pairs[i % 7]) / half).toFixed(3)}vw`,
                "--c": s.color,
                backgroundColor: s.color,
                color: s.ink,
              } as CSSProperties
            }
          >
            <picture>
              <source media="(max-width: 760px)" srcSet={renderWide(s.key)} />
              <img className="col-pic" src={renderTall(s.key)} alt="" loading={i > 5 ? "lazy" : undefined} />
            </picture>
            <button className="col-tab" type="button" aria-expanded={on} onClick={tap} onFocus={() => !typed && !phone() && setOpen([s.key])}>
              <span className="col-count">{inSection(s.key).length}</span>
              <span className="col-name">{t.sections[s.key]}</span>
            </button>
            {on && (
              <div className="pan">
                <h2 className="pan-h">{t.sections[s.key].replace(/\u00ad/g, "")}</h2>
                <ul>
                  {rows.map((r) => (
                    <WallRow key={r.v.id} {...r} light={light} />
                  ))}
                </ul>
                <L to={`/catalog/${s.slug}`} className="go">
                  {t.wall.whole(inSection(s.key).length)} <Arrow />
                </L>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

function WallRow({ v, n, light }: Row & { light: boolean }) {
  const { t, lang } = useLang();
  const shop = useShop();
  const have = useLines()[v.id] ?? 0;
  const price = priceOf(v, shop);
  const add = n || stepOf(v, shop);
  const name = variantName(v, lang);
  return (
    <li className="wall-row">
      <L to={`/catalog/${v.product.id}?v=${encodeURIComponent(v.id)}`} className="wall-name">
        <span>{name}</span>
        <span className="wall-price">
          {n ? t.wall.forSum(t.count(n, v.product.unit), money(price * n, lang)) : money(price, lang)}
          {have > 0 && t.wall.have(fmt(have))}
        </span>
      </L>
      <button className={`plus ${light ? "white" : "dark"}`} type="button" aria-label={t.wall.add(`${name}, ${t.count(add, v.product.unit)}`)} onClick={() => box.add(v.id, add)}>
        {add > 1 ? <span>+{add}</span> : <Plus />}
      </button>
    </li>
  );
}
