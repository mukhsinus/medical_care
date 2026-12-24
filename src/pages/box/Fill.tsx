import type { CSSProperties } from "react";
import { spriteOf } from "@/lib/art";
import { section, variants } from "@/lib/catalog";
import { money } from "@/lib/format";
import { box, useTotals } from "@/state/box";
import { useLang } from "@/state/lang";
import { availability, priceOf, useShop } from "@/state/shop";

const OFFERS = [
  ["20|m|blue", "glove", 1],
  ["161||", "edta", 1],
  ["58||", "bandage", 10],
  ["97||", "septodez", 1],
  ["26|20g|", "catheter", 10],
] as const;

/** Things every clinic uses, each in the quantity that is missing to the minimum. */
export function Fill() {
  const { t, lang } = useLang();
  const shop = useShop();
  const { left } = useTotals();
  const offers = OFFERS.map(([id, name, step]) => {
    const v = variants.get(id)!;
    const price = priceOf(v, shop);
    const n = Math.max(1, Math.ceil(left / price / step)) * step;
    return { id, v, n, sum: price * n, text: t.box.quick[name](n) };
  })
    .filter((o) => availability(o.v, shop) !== "off")
    .sort((a, b) => a.sum - b.sum)
    .slice(0, 4);
  return (
    <section className="box-fill" id="fill">
      <h2 className="h3">{t.box.fill}</h2>
      <div className="throws">
        {offers.map(({ id, v, n, sum, text }) => {
          const s = section(v.product.section);
          return (
            <button key={id} className="throw" type="button" onClick={() => box.addAll({ [id]: n }, t.undo.added(text))} style={{ "--c": s.color, "--i": s.ink } as CSSProperties}>
              <i aria-hidden="true">
                <img src={spriteOf(v).src} alt="" />
              </i>
              <span>
                {text}
                <br />
                <span>{money(sum, lang)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
