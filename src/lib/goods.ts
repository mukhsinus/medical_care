/** Small facts about goods that several pages show. */
import type { Lang, Photo, Product, Variant } from "./catalog";
import { photosOf, sizeName, variantsOf } from "./catalog";
import { money } from "./format";
import type { Dict } from "@/locales/ru";
import { availability, inStock, priceOf, priceRange } from "@/state/shop";

/** Cheap things are bought by tens, so one press adds ten. */
export const stepOf = (v: Variant, s?: Parameters<typeof priceOf>[1]) => (v.product.unit === "pcs" && priceOf(v, s) < 6000 ? 10 : 1);

/** Up to three different photos of a product, of different colours or sizes first. */
export function coverPhotos(p: Product, limit = 3): Photo[] {
  const out = new Map<string, Photo>();
  const lists = variantsOf(p).map(photosOf);
  for (let i = 0; out.size < limit && i < 6; i++)
    for (const list of lists) {
      if (list[i] && out.size < limit) out.set(list[i][0], list[i]);
    }
  return [...out.values()];
}

type ShopState = Parameters<typeof priceOf>[1];

/** "5 620 сум" or "от 385 сум" */
export function priceText(p: Product, lang: Lang, t: Dict, s?: ShopState) {
  const { min, varies } = priceRange(p, s);
  return varies ? t.goods_.from(money(min, lang)) : money(min, lang);
}
export const isInStock = (p: Product, s?: ShopState) => variantsOf(p).some((v) => inStock(v, s) > 0);

/** One line about a product: what lies in the warehouse, how many are in a pack. */
export function factsOf(p: Product, lang: Lang, t: Dict, s?: ShopState) {
  const list = variantsOf(p);
  const there = list.filter((v) => inStock(v, s) > 0);
  const sizes = [...new Set(there.map((v) => sizeName(v.size, lang)))].filter(Boolean);
  const stock = list.every((v) => availability(v, s) === "off")
    ? t.goods_.off
    : !there.length
      ? t.goods_.toOrderLong
      : list.length === 1
        ? t.goods_.inStockN(t.count(inStock(there[0], s), p.unit))
        : sizes.length > 1 && sizes.length < 7
          ? t.goods_.inStockSizes(sizes.join(", "))
          : t.goods_.inStock;
  return p.pack && p.unit === "pack" ? `${stock}, ${t.goods_.packOf(p.pack)}` : stock;
}
export const perUnit = (v: Variant, lang: Lang, t: Dict, s?: ShopState) => `${money(priceOf(v, s), lang)} ${t.per[v.product.unit]}`;
