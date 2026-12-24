/** Title, description, addresses in other languages: what search engines and previews read. */
import { useEffect } from "react";
import { useLocation } from "react-router";
import { LANGS } from "./catalog";

const SITE = "https://medicare.uz";

function tag(selector: string, create: () => HTMLElement, attr: string, value: string) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) document.head.append((el = create()));
  el.setAttribute(attr, value);
}
const meta = (key: "name" | "property", name: string, value: string) =>
  tag(
    `meta[${key}="${name}"]`,
    () => {
      const el = document.createElement("meta");
      el.setAttribute(key, name);
      return el;
    },
    "content",
    value,
  );
const link = (rel: string, lang: string, href: string) =>
  tag(
    `link[rel="${rel}"]${lang ? `[hreflang="${lang}"]` : ""}`,
    () => {
      const el = document.createElement("link");
      el.rel = rel;
      if (lang) el.hreflang = lang;
      return el;
    },
    "href",
    href,
  );

interface Head {
  title: string;
  description?: string;
  /** Pages that are only for their owner. */
  hidden?: boolean;
  image?: string;
}
export function useHead({ title, description, hidden, image }: Head) {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = /medicare/i.test(title) ? title : `${title} · Medicare`;
    const [, first, ...rest] = pathname.split("/");
    // the pages for managers have no language in the address and are always in Russian
    const lang = LANGS.find((l) => l === first) ?? "ru";
    const path = rest.filter(Boolean).join("/");
    document.documentElement.lang = lang;
    if (description) {
      meta("name", "description", description);
      meta("property", "og:description", description);
    }
    meta("property", "og:title", document.title);
    meta("property", "og:image", SITE + (image ?? "/og.jpg"));
    meta("name", "robots", hidden ? "noindex" : "index, follow");
    if (hidden) return document.head.querySelectorAll('link[rel="canonical"], link[rel="alternate"]').forEach((el) => el.remove());
    const href = (l: string) => `${SITE}/${l}${path ? `/${path}` : ""}`;
    link("canonical", "", href(lang));
    for (const l of LANGS) link("alternate", l, href(l));
    link("alternate", "x-default", href("uz"));
  }, [title, description, hidden, image, pathname]);
}
