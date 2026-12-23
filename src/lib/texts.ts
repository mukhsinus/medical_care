/** Descriptions of goods, loaded only on the page of a product. */
import type { Lang, Variant } from "./catalog";
import { part } from "./part";

type Texts = Record<string, string>;
const loaders: Record<Lang, () => Promise<{ default: Texts }>> = {
  ru: () => import("virtual:texts/ru"),
  uz: () => import("virtual:texts/uz"),
  en: () => import("virtual:texts/en"),
};
const loaded: Partial<Record<Lang, Promise<Texts>>> = {};
/** A product page without its description is still a product page: nothing breaks if it does not come. */
export const loadTexts = (lang: Lang) =>
  (loaded[lang] ??= part(loaders[lang]).then(
    (m) => m.default,
    () => {
      delete loaded[lang];
      return {};
    },
  ));
export const textOf = (texts: Texts, v: Variant) => texts[`${v.product.id}|${v.size?.key}`] ?? texts[v.product.id] ?? "";
