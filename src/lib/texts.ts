/** Descriptions of goods, loaded only on the page of a product. */
import type { Lang, Variant } from "./catalog";

type Texts = Record<string, string>;
const loaders: Record<Lang, () => Promise<{ default: Texts }>> = {
  ru: () => import("virtual:texts/ru"),
  uz: () => import("virtual:texts/uz"),
  en: () => import("virtual:texts/en"),
};
const loaded: Partial<Record<Lang, Promise<Texts>>> = {};
export const loadTexts = (lang: Lang) => (loaded[lang] ??= loaders[lang]().then((m) => m.default));
export const textOf = (texts: Texts, v: Variant) => texts[`${v.product.id}|${v.size?.key}`] ?? texts[v.product.id] ?? "";
