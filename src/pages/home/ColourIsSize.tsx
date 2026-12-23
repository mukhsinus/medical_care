import { useState } from "react";
import { SCENES } from "@/lib/art";
import { LIGHT, product, productName, variantId, variants } from "@/lib/catalog";
import { box } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { perUnit } from "@/lib/goods";
import { useShop } from "@/state/shop";
import { Flood } from "@/ui/Flood";

const CATHETER = product(26)!;

/** The colour of a cannula is its size. Press a colour, and the whole page takes it. */
export function ColourIsSize() {
  const { t, lang } = useLang();
  const shop = useShop();
  const [size, setSize] = useState("20g");
  const { ink } = SCENES[size];
  const v = variants.get(variantId(CATHETER, size))!;
  const button = ink === LIGHT ? "white" : "dark";
  return (
    <section className="flood" aria-label={t.colour.title}>
      <Flood value={size} layer={scene} />
      <div className="code" style={{ color: ink }}>
        <h2 className="h2">{t.colour.title}</h2>
        <p className="lead">{t.colour.text}</p>
        <div className="discs" role="group" aria-label={t.colour.group}>
          {Object.entries(SCENES).map(([key, s]) => (
            <button
              key={key}
              className="disc"
              type="button"
              aria-pressed={key === size}
              aria-label={`${key.toUpperCase()}, ${t.colour.names[key]}`}
              onClick={() => setSize(key)}
              style={{ background: s.color, color: s.ink }}
            >
              {key.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="code-buy">
          <div>
            <div className="h3">
              {productName(CATHETER, lang)}, {size.toUpperCase()}
            </div>
            <div className="lead">
              {perUnit(v, lang, t, shop)}, {t.colour.names[size]}
            </div>
          </div>
          <div className="row-gap">
            <button className={`pill fill ${button}`} type="button" onClick={() => box.add(v.id, 10)}>
              {t.colour.add}
            </button>
            <L className="pill line" to={`/catalog/${CATHETER.id}?v=${encodeURIComponent(v.id)}`}>
              {t.colour.open}
            </L>
          </div>
        </div>
      </div>
    </section>
  );
}

const scene = (size: string) => (
  <picture>
    <source media="(max-width: 760px)" srcSet={SCENES[size].tall} />
    <img src={SCENES[size].wide} alt="" loading="lazy" style={{ backgroundColor: SCENES[size].color }} />
  </picture>
);
