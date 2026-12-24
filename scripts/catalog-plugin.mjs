/**
 * Gives the site the same catalog the server sells from (backend/data/catalog.json).
 *
 *   virtual:catalog      goods, sizes, colours, prices, names in three languages
 *   virtual:texts/ru     descriptions in one language, loaded only on a product page
 *
 * Photo names are replaced by [id, width, height] from src/data/photos.json, which
 * scripts/photos.mjs keeps up to date. A build also gets a fresh sitemap.xml and 404.html.
 */
import { copyFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CATALOG = path.join(ROOT, "backend/data/catalog.json");
const PHOTOS = path.join(ROOT, "src/data/photos.json");
const read = async (file) => JSON.parse(await readFile(file, "utf8"));
const module = (value) => `export default JSON.parse(${JSON.stringify(JSON.stringify(value))})`;

export async function siteCatalog() {
  const [{ colors, products }, photos] = await Promise.all([read(CATALOG), read(PHOTOS)]);
  const pics = (list) => (list || []).map((ref) => photos[ref.normalize("NFC")]).filter(Boolean);
  return {
    colors,
    products: products.map((p) => ({
      id: p.id,
      section: p.section,
      unit: p.unit,
      pack: p.pack,
      name: p.name,
      price: p.price,
      ikpu: p.ikpu,
      vat: p.vat,
      sizes: p.sizes?.map((s) => ({ key: s.key, name: s.name, price: s.price, pack: s.pack, ikpu: s.ikpu, photos: pics(s.photos) })),
      colors: p.colors?.map((c) => ({ key: c.key, photos: pics(c.photos) })),
      photos: pics(p.photos),
    })),
  };
}

export async function siteTexts(lang) {
  const { products } = await read(CATALOG);
  const out = {};
  for (const p of products) {
    if (p.text?.[lang]) out[p.id] = p.text[lang];
    for (const s of p.sizes || []) if (s.text?.[lang]) out[`${p.id}|${s.key}`] = s.text[lang];
  }
  return out;
}

/** Every page a search engine should know, in three languages. */
export async function sitemap() {
  const { products } = await read(CATALOG);
  const slugs = [...(await readFile(path.join(ROOT, "src/lib/catalog.ts"), "utf8")).matchAll(/^ {2}S\("\w+", "([\w-]+)"/gm)].map((m) => m[1]);
  if (slugs.length !== 14) throw new Error(`sitemap: ${slugs.length} sections found instead of 14`);
  const pages = ["", "/catalog", ...slugs.map((x) => `/catalog/${x}`), ...products.map((p) => `/catalog/${p.id}`), "/about", "/contacts", "/legal/privacy", "/legal/terms"];
  const href = (lang, page) => `https://medicare.uz/${lang}${page}`;
  const others = (page) => ["ru", "uz", "en"].map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${href(l, page)}"/>`).join("");
  const urls = pages.flatMap((page) => ["ru", "uz", "en"].map((l) => `<url><loc>${href(l, page)}</loc>${others(page)}</url>`));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
}

export default function catalogPlugin() {
  return {
    name: "medicare-catalog",
    resolveId(id) {
      return id.startsWith("virtual:catalog") || id.startsWith("virtual:texts/") ? `\0${id}` : null;
    },
    async load(id) {
      if (!id.startsWith("\0virtual:")) return null;
      this.addWatchFile(CATALOG);
      this.addWatchFile(PHOTOS);
      return id.startsWith("\0virtual:texts/") ? module(await siteTexts(id.slice(-2))) : module(await siteCatalog());
    },
    async generateBundle() {
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: await sitemap() });
    },
    /** For addresses that no file and no line of public/_redirects answers. */
    async writeBundle({ dir }) {
      await copyFile(path.join(dir, "index.html"), path.join(dir, "404.html"));
    },
  };
}
