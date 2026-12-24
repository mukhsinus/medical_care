/** The language of the page: it comes from the address, /ru/..., /uz/..., /en/... */
import { createContext, use, useCallback, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import type { LinkProps } from "react-router";
import { LANGS } from "@/lib/catalog";
import type { Lang } from "@/lib/catalog";
import { part } from "@/lib/part";
import { load, save } from "@/lib/store";
import type { Dict } from "@/locales/ru";

const loaders: Record<Lang, () => Promise<{ default: Dict }>> = {
  ru: () => import("@/locales/ru"),
  uz: () => import("@/locales/uz"),
  en: () => import("@/locales/en"),
};
const dicts: Partial<Record<Lang, Promise<Dict>>> = {};
export function loadDict(lang: Lang) {
  if (!dicts[lang]) {
    dicts[lang] = part(loaders[lang]).then((m) => m.default);
    dicts[lang].catch(() => delete dicts[lang]); // the next try starts anew
  }
  return dicts[lang];
}

export const isLang = (value: string | undefined): value is Lang => LANGS.includes(value as Lang);
export const rememberLang = (lang: Lang) => save("mc_lang", lang);
/** For the bare address: what was chosen before, then the browser's language, then Uzbek. */
export function guessLang(): Lang {
  const chosen = load<string>("mc_lang", "");
  if (isLang(chosen)) return chosen;
  for (const l of navigator.languages ?? []) {
    const short = l.slice(0, 2).toLowerCase();
    if (isLang(short)) return short;
  }
  return "uz";
}

interface Value {
  lang: Lang;
  t: Dict;
  /** "/basket" -> "/ru/basket" */
  to: (path: string) => string;
}
const Context = createContext<Value | null>(null);
export const useLang = () => useContext(Context)!;

export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  const t = use(loadDict(lang));
  const to = useCallback((path: string) => `/${lang}${path === "/" ? "" : path}`, [lang]);
  const value = useMemo(() => ({ lang, t, to }), [lang, t, to]);
  return <Context value={value}>{children}</Context>;
}

/** A link inside the current language. */
export function L({ to: path, ...rest }: Omit<LinkProps, "to"> & { to: string }) {
  const { to } = useLang();
  return <Link to={to(path)} {...rest} />;
}
