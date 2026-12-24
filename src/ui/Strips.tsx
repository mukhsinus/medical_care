import { useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { photoUrl, productName, section, variantsOf } from "@/lib/catalog";
import type { Product } from "@/lib/catalog";
import { coverPhotos, factsOf, priceText } from "@/lib/goods";
import { useLines } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { useShop } from "@/state/shop";
import { Cells } from "./Cells";
import { Arrow } from "./icons";
import { Stepper } from "./Qty";

/**
 * Goods as strips. A strip opens under the mouse and shows photos and sizes to type a
 * quantity into. On a touch screen a tap opens it and the others stay as they are, so
 * nothing slides away from under the finger.
 */
export function Strips({ items, first = -1, meta }: { items: Product[]; first?: number; meta?: (p: Product) => string }) {
  const [open, setOpen] = useState<number[]>(first >= 0 && items[first] ? [items[first].id] : []);
  return (
    <ul className="strips">
      {items.map((p) => (
        <Strip
          key={p.id}
          p={p}
          on={open.includes(p.id)}
          meta={meta?.(p)}
          only={() => setOpen((o) => (o.length === 1 && o[0] === p.id ? o : [p.id]))}
          toggle={() => setOpen((o) => (o.includes(p.id) ? o.filter((x) => x !== p.id) : [...o, p.id]))}
        />
      ))}
    </ul>
  );
}

const TILT = [[-4], [-6, 3], [-8, 2, -3]];

function Strip({ p, on, only, toggle, meta }: { p: Product; on: boolean; only: () => void; toggle: () => void; meta?: string }) {
  const { lang, t } = useLang();
  const shop = useShop();
  const lines = useLines();
  const s = section(p.section);
  const list = variantsOf(p);
  const single = list.length === 1;
  const name = productName(p, lang);
  const [seen, setSeen] = useState(on);
  const pressedWith = useRef("");
  const photos = coverPhotos(p);
  const have = list.reduce((a, v) => a + (lines[v.id] ?? 0), 0);
  if (on && !seen) setSeen(true);

  const enter = (e: PointerEvent) => {
    if (e.pointerType === "mouse") only();
  };
  return (
    <li className="strip" data-on={on} data-many={!single} onPointerEnter={enter} style={{ "--c": s.color, "--i": s.ink } as CSSProperties}>
      <button
        className="strip-tap"
        type="button"
        aria-expanded={on}
        aria-label={name}
        onPointerDown={(e) => {
          pressedWith.current = e.pointerType;
        }}
        onClick={() => {
          // the mouse has already opened it; a finger or a key opens and closes
          if (pressedWith.current !== "mouse") toggle();
          pressedWith.current = "";
        }}
      />
      <div className="strip-text">
        <h3 className="strip-name" data-long={name.length > 44}>
          {/* a finger opens the strip first, the link to the product is inside */}
          <L to={`/catalog/${p.id}`} tabIndex={-1}>
            {name}
          </L>
        </h3>
        <div className="strip-meta">
          <span>
            {meta ?? factsOf(p, lang, t, shop)}
            <L to={`/catalog/${p.id}`} className="go">
              {t.goods_.open} <Arrow />
            </L>
          </span>
        </div>
      </div>
      <div className="strip-photos" aria-hidden="true">
        {seen &&
          photos.map((f, i) => (
            <div key={f[0]} className="card" style={{ "--r": `${TILT[photos.length - 1][i]}deg` } as CSSProperties}>
              <img src={photoUrl(f)} width={f[1]} height={f[2]} alt="" loading="lazy" />
            </div>
          ))}
      </div>
      <div className="strip-price">
        {priceText(p, lang, t, shop)}
        {!single && have > 0 && <b className="strip-have">{t.count(have, p.unit)}</b>}
      </div>
      {single ? <Stepper id={list[0].id} name={name} /> : <span className="strip-sizes">{t.sizes(p.sizes?.length ?? p.colors!.length)}</span>}
      {!single && <div className="strip-cells">{seen && <Cells p={p} limit={11} />}</div>}
    </li>
  );
}
