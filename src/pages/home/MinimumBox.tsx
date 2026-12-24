import type { CSSProperties } from "react";
import { spriteOf } from "@/lib/art";
import { section, variants } from "@/lib/catalog";
import { money } from "@/lib/format";
import { box, useTotals } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { priceOf, useShop } from "@/state/shop";
import { CrateView } from "@/ui/CrateView";

const QUICK: [id: string, count: number][] = [
  ["26|20g|", 10],
  ["20|m|blue", 1],
  ["58||", 10],
  ["161||", 1],
  ["8|1ml12mm|", 30],
  ["97||", 1],
];

/** The minimum order as a box with a red line: things fall in, the line turns green. */
export function MinimumBox() {
  const { t, lang } = useLang();
  const shop = useShop();
  const { sum, left, ok, min } = useTotals();
  const title = t.min.title(money(min, lang));
  return (
    <section className="minimum" id="box">
      <h2 className="h2 minimum-h" style={{ "--n": title.length } as CSSProperties}>
        {title}
      </h2>
      <div className="minimum-in">
        <div className="crate-wrap">
          <CrateView />
        </div>
        <div className="minimum-side">
          <p className="lead">{t.min.text}</p>
          <div className="throws">
            {QUICK.map(([id, n], i) => {
              const v = variants.get(id)!;
              const s = section(v.product.section);
              return (
                <button key={id} className="throw" type="button" onClick={() => box.add(id, n)} style={{ "--c": s.color, "--i": s.ink } as CSSProperties}>
                  <i aria-hidden="true">
                    <img src={spriteOf(v).src} alt="" loading="lazy" />
                  </i>
                  <span>
                    {t.min.quick[i]}
                    <br />
                    <span>{money(priceOf(v, shop) * n, lang)}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="minimum-sum">
            <div aria-live="polite">
              <div className="sum">{money(sum, lang)}</div>
              <div className="left" data-ok={ok}>
                {ok ? t.min.ok : t.min.left(money(left, lang))}
              </div>
            </div>
            <L className="pill dark" to="/basket">
              {t.min.open}
            </L>
          </div>
        </div>
      </div>
    </section>
  );
}
