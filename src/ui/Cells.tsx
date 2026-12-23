import { useState } from "react";
import type { CSSProperties } from "react";
import { colourName, colourNames, paint, sizeName, variantId, variantName, variants } from "@/lib/catalog";
import type { Product } from "@/lib/catalog";
import { fmt } from "@/lib/format";
import { useLines } from "@/state/box";
import { useLang } from "@/state/lang";
import { inStock, priceOf, priceRange, useShop } from "@/state/shop";
import { QtyInput } from "./Qty";

/** The colour that opens first: what is already in the box, then what is in the warehouse. */
export function firstColour(p: Product, lines: Record<string, number>, has: (id: string) => boolean) {
  const keys = (p.colors ?? []).map((c) => c.key);
  const ids = (c: string) => (p.sizes ?? [undefined]).map((z) => variantId(p, z?.key, c));
  return keys.find((c) => ids(c).some((id) => lines[id])) ?? keys.find((c) => ids(c).some(has)) ?? keys[0];
}

export function ColourDots({ p, value, set }: { p: Product; value: string; set: (key: string) => void }) {
  const { lang, t } = useLang();
  const lines = useLines();
  return (
    <div className="dots" role="group" aria-label={t.goods_.colour}>
      {p.colors!.map(({ key }) => {
        const n = (p.sizes ?? [undefined]).reduce((a, z) => a + (lines[variantId(p, z?.key, key)] ?? 0), 0);
        return (
          <button key={key} type="button" aria-pressed={key === value} aria-label={colourName(key, lang) + (n ? `, ${n}` : "")} title={colourName(key, lang)} onClick={() => set(key)}>
            <i style={{ background: colourNames[key].hex }} data-has={n > 0} />
          </button>
        );
      })}
      <span>{colourName(value, lang)}</span>
    </div>
  );
}

/**
 * Every size of a product as a cell to type a quantity into. Cells take the maker's
 * colour of the size where there is one.
 */
export function Cells({ p, limit }: { p: Product; limit?: number }) {
  const { lang, t } = useLang();
  const lines = useLines();
  const shop = useShop();
  const [chosen, setColour] = useState("");
  const [all, setAll] = useState(false);
  const { varies } = priceRange(p, shop);
  const colour = p.colors ? chosen || firstColour(p, lines, (id) => inStock(variants.get(id)!, shop) > 0) : undefined;
  const onlyColours = p.colors && !p.sizes;
  const keys = onlyColours ? p.colors!.map((c) => variantId(p, undefined, c.key)) : p.sizes!.map((z) => variantId(p, z.key, colour));
  const cut = limit && !all && keys.length > limit ? limit - 1 : keys.length;

  return (
    <>
      {p.colors && !onlyColours && <ColourDots p={p} value={colour!} set={setColour} />}
      <div className="cells">
        {keys.slice(0, cut).map((id) => {
          const v = variants.get(id)!;
          const { bg, ink, coded } = paint(v);
          const price = varies ? fmt(priceOf(v, shop)) : "";
          const label = onlyColours ? colourName(v.colour, lang) : sizeName(v.size, lang);
          return (
            <label key={id} className="cell" data-on={Boolean(lines[id])} data-coded={coded && !(p.colors && !onlyColours)} style={{ "--cc": bg, "--ci": ink } as CSSProperties}>
              <span className="cell-l">{label}</span>
              <QtyInput id={id} label={t.goods_.qty(variantName(v, lang))} />
              {price && <span className="cell-p">{price}</span>}
            </label>
          );
        })}
        {cut < keys.length && (
          <button className="cell-more" type="button" onClick={() => setAll(true)}>
            {t.ask.more(keys.length - cut)}
          </button>
        )}
      </div>
    </>
  );
}
