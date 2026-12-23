import { useState } from "react";
import type { CSSProperties } from "react";
import { SPRITES } from "@/lib/art";
import { colourNames, mix, paint, productName, sizeName, splitName, variants, variantId, variantName, inkOn } from "@/lib/catalog";
import type { Section, Variant } from "@/lib/catalog";
import { fmt, money } from "@/lib/format";
import type { Column, Row, Table } from "@/lib/tables";
import { useLines } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { inStock, priceOf, priceRange, useShop } from "@/state/shop";
import { ColourDots, firstColour } from "@/ui/Cells";
import { Back } from "@/ui/icons";
import { QtyInput } from "@/ui/Qty";

/** Every size of a kind of goods at once: a quantity is typed right into the colour. */
export function SizeTable({ s, name, table, corner }: { s: Section; name: string; table: Table; corner: string }) {
  const { t } = useLang();
  const lines = useLines();
  const coded = table.art === "cannula" || table.art === "ring" || table.art === "tube";
  const used = (c: Column) => table.rows.some((r) => inBox(r.cells[c.key], lines));
  return (
    <section className="sizes" data-art={table.art} style={{ "--n": table.columns.length } as CSSProperties}>
      <div className="sizes-intro">
        <L className="go back" to="/catalog">
          <Back /> {t.nav.catalog}
        </L>
        <h1 className="sizes-h1" style={{ "--l": longest(name) } as CSSProperties}>
          {name}
        </h1>
        <p className="lead">{coded ? t.section.hint : t.section.hintSize}</p>
      </div>
      <div role="table" aria-label={corner}>
        <div role="row" className="sizes-row sizes-head">
          <span role="columnheader" className="sizes-corner">
            {corner}
          </span>
          {table.columns.map((c) => (
            <span role="columnheader" key={c.key} className="sizes-col" data-on={used(c)} style={{ background: c.color, color: c.ink, "--s": c.size } as CSSProperties}>
              <Drawing art={table.art} c={c} />
              <span className="sizes-label">
                <b>{table.art === "tube" ? t.section.caps[c.key] : c.label}</b>
                {table.art === "cannula" && <span>{t.colour.names[c.key]}</span>}
                {table.art === "syringe" && <span>{t.section.ml}</span>}
                {s.key === "uro" && <span>{t.section.mm(c.mm!.toFixed(1).replace(".", ","))}</span>}
              </span>
            </span>
          ))}
        </div>
        {table.rows.map((row, i) => (
          <TableRow key={i} row={row} index={i} columns={table.columns} />
        ))}
      </div>
    </section>
  );
}
const longest = (name: string) => Math.max(8.5, ...name.split(/[\s\u00a0]+/).map((w) => w.length));
/** Is this size in the box, whatever the colour? */
const inBox = (v: Variant | undefined, lines: Record<string, number>) => Boolean(v && (v.product.colors ?? [undefined]).some((c) => lines[variantId(v.product, v.size?.key, c?.key)]));

function TableRow({ row, index, columns }: { row: Row; index: number; columns: Column[] }) {
  const { t, lang } = useLang();
  const shop = useShop();
  const lines = useLines();
  const [chosen, setColour] = useState("");
  const p = row.product;
  const colour = p?.colors ? chosen || firstColour(p, lines, (id) => inStock(variants.get(id)!, shop) > 0) : undefined;
  const { min, varies } = p ? priceRange(p, shop) : { min: 0, varies: true };
  const shown = Object.keys(row.cells).length;
  const extra = p?.sizes ? p.sizes.length - shown : 0;
  const { brand, kind } = p ? splitName(p, lang) : { brand: "", kind: t.section.capRows[index] };

  return (
    <div role="row" className="sizes-row">
      <span role="rowheader" className="sizes-name">
        {p ? (
          <L to={`/catalog/${p.id}`} aria-label={productName(p, lang)}>
            {brand || kind}
          </L>
        ) : (
          <b>{kind}</b>
        )}
        {p && !varies && <span>{money(min, lang)}</span>}
        {extra > 0 && (
          <L className="sizes-extra" to={`/catalog/${p!.id}`}>
            {t.section.extra(extra)}
          </L>
        )}
        {p?.colors && <ColourDots p={p} value={colour!} set={setColour} />}
      </span>
      {columns.map((c) => {
        const base = row.cells[c.key];
        if (!base)
          return (
            <span role="cell" key={c.key} className="sizes-cell">
              <span className="sizes-none" style={{ background: p?.colors ? "#eef0f3" : c.color }} />
            </span>
          );
        const v = p?.colors ? variants.get(variantId(p, base.size?.key, colour))! : base;
        return (
          <span role="cell" key={c.key} className="sizes-cell">
            <Cell v={v} c={c} price={varies ? priceOf(v, shop) : 0} on={Boolean(lines[v.id])} alone={!p} />
          </span>
        );
      })}
    </div>
  );
}

function Cell({ v, c, price, on, alone }: { v: Variant; c: Column; price: number; on: boolean; alone: boolean }) {
  const { t, lang } = useLang();
  // gloves are filled with the colour of the glove, everything else with the colour of the size
  const own = v.colour ? { bg: colourNames[v.colour].hex, ink: paint(v).ink } : { bg: c.color, ink: c.ink };
  const light = v.colour ? (inkOn(own.bg) === "#ffffff" ? mix(own.bg, "#ffffff", 0.55) : own.bg) : c.color;
  const volume = alone ? /[\d,]+\u00a0?мл|[\d,.]+\u00a0?ml/i.exec(productName(v.product, lang))?.[0] : undefined;
  const label = alone ? volume : c.label && v.size && parseFloat(c.label.replace(",", ".")) !== parseFloat(sizeName(v.size, lang).replace(",", ".")) && !/[A-Z]/.test(c.label) ? sizeName(v.size, lang) : "";
  return (
    <label className="sizes-field" data-on={on} style={{ "--b": own.bg, "--i": own.ink, "--l": light } as CSSProperties}>
      {alone ? (
        <L className="sizes-own" to={`/catalog/${v.product.id}`}>
          {label}
        </L>
      ) : (
        label && <span className="sizes-own">{label}</span>
      )}
      <QtyInput id={v.id} label={t.goods_.qty(variantName(v, lang))} />
      {price > 0 && <span className="sizes-price">{fmt(price)}</span>}
    </label>
  );
}

function Drawing({ art, c }: { art: Table["art"]; c: Column }) {
  if (art === "ring") return <i className="ring" aria-hidden="true" />;
  const sprite = art === "cannula" ? SPRITES[c.key as "20g"] : art === "syringe" ? SPRITES.syringe : art === "glove" ? SPRITES.glove : SPRITES[c.key as "red"];
  return <img src={sprite.src} alt="" style={{ filter: "drop-shadow(var(--drop))" }} />;
}
