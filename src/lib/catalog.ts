/** Goods, sizes and names. The data comes from backend/data/catalog.json, the server's own catalog. */
import data from "virtual:catalog";

export const LANGS = ["ru", "uz", "en"] as const;
export type Lang = (typeof LANGS)[number];
export type Text = string | Record<Lang, string>;
export type Unit = "pcs" | "pack" | "pair" | "roll" | "box" | "set";
/** File id, width and height of the big copy: /p/<id>-l.webp and /p/<id>-s.webp */
export type Photo = [id: string, width: number, height: number];

export interface Size {
  key: string;
  name: Text;
  price?: number;
  pack?: number;
  ikpu?: string;
  photos?: Photo[];
}
export interface Product {
  id: number;
  section: SectionKey;
  unit: Unit;
  pack?: number;
  name: Text;
  price?: number;
  ikpu?: string;
  vat?: number;
  sizes?: Size[];
  colors?: { key: string; photos?: Photo[] }[];
  photos: Photo[];
}
export interface CatalogData {
  colors: Record<string, Record<Lang, string> & { hex: string }>;
  products: Product[];
}

export const products = data.products;
export const colourNames = data.colors;
const byId = new Map(products.map((p) => [p.id, p]));
export const product = (id: number | string) => byId.get(Number(id));

/* ---------- sections ---------- */

export type SectionKey =
  | "syr" | "iv" | "air" | "glove" | "linen" | "gauze" | "surg"
  | "uro" | "gyn" | "diag" | "disinf" | "ster" | "lab" | "dent";

export const DARK = "#0b1420";
export const LIGHT = "#ffffff";

export interface Section {
  key: SectionKey;
  slug: string;
  color: string;
  ink: string;
  /** Three goods shown when the column opens on the home page. */
  top: string[];
}
const S = (key: SectionKey, slug: string, color: string, ink: string, top: string[]): Section => ({ key, slug, color, ink, top });

export const sections: Section[] = [
  S("syr", "syringes", "#ff6a13", DARK, ["8|1ml12mm|", "4|5ml|", "1|10ml|"]),
  S("iv", "iv-catheters", "#ff9dbb", DARK, ["26|20g|", "27|23g|", "16||"]),
  S("air", "anesthesia", "#bfe4f5", DARK, ["37|7mm|", "142|26g|", "29||"]),
  S("glove", "gloves", "#2242e6", LIGHT, ["20|m|blue", "21|m|black", "182|box50|white"]),
  S("linen", "linen", "#86d3bd", DARK, ["148||white", "73||", "77||"]),
  S("gauze", "dressings", "#f1e9dc", DARK, ["58||", "72|45b29|", "49||"]),
  S("surg", "surgery", "#0f5b47", LIGHT, ["48|15|", "47|11|", "90||"]),
  S("uro", "urology", "#ffc21a", DARK, ["32|16chfr|", "35||", "40|16fr|"]),
  S("gyn", "gynecology", "#c7b0f2", DARK, ["44|m|", "46|m|", "41||"]),
  S("diag", "diagnostics", "#d02830", LIGHT, ["180||", "178||", "145||"]),
  S("disinf", "disinfection", "#56b4ee", DARK, ["97||", "99||", "107|1l|"]),
  S("ster", "sterilization", "#cfa271", DARK, ["134|90b260|", "110||", "137||"]),
  S("lab", "laboratory", "#6a3bc4", LIGHT, ["161||", "167|21g|", "173|60mlws|"]),
  S("dent", "dental", "#083860", LIGHT, ["85||", "86||", "87|600pc|"]),
];
const sectionByKey = new Map(sections.map((s) => [s.key, s]));
export const section = (key: SectionKey) => sectionByKey.get(key)!;
export const sectionBySlug = (slug: string) => sections.find((s) => s.slug === slug);
export const inSection = (key: SectionKey) => products.filter((p) => p.section === key);

/* ---------- variants: what is really sold ---------- */

export interface Variant {
  /** "26|20g|": product, size, colour. The server uses the same id. */
  id: string;
  product: Product;
  size?: Size;
  colour?: string;
  /** Price from the catalog; the live one is in state/shop. */
  base: number;
  pack?: number;
  /** Has a fiscal code, so it can be paid online. */
  fiscal: boolean;
}

export const variants = new Map<string, Variant>();
const ofProduct = new Map<number, Variant[]>();
for (const p of products) {
  const list: Variant[] = [];
  for (const size of p.sizes ?? [undefined])
    for (const colour of p.colors ?? [undefined]) {
      const v: Variant = {
        id: `${p.id}|${size?.key ?? ""}|${colour?.key ?? ""}`,
        product: p,
        size,
        colour: colour?.key,
        base: size?.price ?? p.price ?? 0,
        pack: size?.pack ?? p.pack,
        fiscal: Boolean(size?.ikpu ?? p.ikpu),
      };
      variants.set(v.id, v);
      list.push(v);
    }
  ofProduct.set(p.id, list);
}
export const variantsOf = (p: Product) => ofProduct.get(p.id)!;
export const variantId = (p: Pick<Product, "id">, size?: string | null, colour?: string | null) => `${p.id}|${size ?? ""}|${colour ?? ""}`;

/* ---------- names ---------- */

export const say = (text: Text | undefined, lang: Lang) =>
  text === undefined ? "" : typeof text === "string" ? text : text[lang] || text.ru;

const QUOTES = /[«“"]([^»”"]+)[»”"]/;
const tidy = (s: string) => s.replace(/[«»“”"]/g, "").replace(/\s{2,}/g, " ").trim();
/** Hyphens and "7 м" must not break across lines. */
const glue = (s: string) =>
  s.replace(/(\d) (?=(см|мл|мм|м|л|г|шт|cm|ml|mm|m|l|g|pcs|dona)(\b|\s|$|[²),]))/gi, "$1\u00a0").replace(/([A-ZА-Я])-([A-ZА-Я])/g, "$1\u2011$2");

/** "Внутривенный катетер «KD-FIX»" -> "Внутривенный катетер KD-FIX" */
export const productName = (p: Product, lang: Lang) => glue(tidy(say(p.name, lang)));

/** The brand and the rest of the name apart, for very big headlines. */
export function splitName(p: Product, lang: Lang): { brand: string; kind: string } {
  const full = say(p.name, lang);
  const brand = QUOTES.exec(full)?.[1] ?? "";
  if (brand) {
    const kind = tidy(full.replace(QUOTES, "")).replace(/\s+,/g, ",");
    return { brand: glue(brand), kind: glue(kind) };
  }
  const known = QUOTES.exec(say(p.name, "ru"))?.[1] ?? "";
  if (known && full.includes(known)) return { brand: glue(known), kind: glue(tidy(full)) };
  return { brand: "", kind: glue(tidy(full)) };
}

export const sizeName = (size: Size | undefined, lang: Lang) => (size ? glue(say(size.name, lang)) : "");
export const colourName = (key: string | undefined, lang: Lang) => (key ? colourNames[key][lang].toLowerCase() : "");
/** "20G", "M, синие": what tells one variant from another. */
export const variantLabel = (v: Variant, lang: Lang) => [sizeName(v.size, lang), colourName(v.colour, lang)].filter(Boolean).join(", ");
export const variantName = (v: Variant, lang: Lang) => [productName(v.product, lang), variantLabel(v, lang)].filter(Boolean).join(", ");

/* ---------- photos ---------- */

export const photoUrl = (photo: Photo, size: "s" | "l" = "s") => `/p/${photo[0]}-${size}.webp`;

/**
 * Photos of exactly this size and colour, or those that belong to no size in particular.
 * If there are none, the nearest size is shown, and `other` says so: a buyer of medical
 * goods must know that the picture is of another size.
 */
export function picturesOf(v: Variant): { list: Photo[]; other?: Size } {
  const { sizes = [], colors = [], photos } = v.product;
  const own = colors.find((c) => c.key === v.colour)?.photos;
  if (own?.length) return { list: own };
  if (v.size?.photos?.length) return { list: v.size.photos };
  const taken = new Set([...sizes, ...colors].flatMap((x) => x.photos ?? []).map((f) => f[0]));
  const common = photos.filter((f) => !taken.has(f[0]));
  if (common.length || !v.size) return { list: common.length ? common : photos };
  const at = sizes.indexOf(v.size);
  const near = sizes.filter((s) => s.photos?.length).sort((a, b) => Math.abs(sizes.indexOf(a) - at) - Math.abs(sizes.indexOf(b) - at))[0];
  return near ? { list: near.photos!, other: near } : { list: photos };
}
export const photosOf = (v: Variant) => picturesOf(v).list;

/* ---------- colour means size ---------- */

export interface Paint {
  bg: string;
  ink: string;
  /** The colour is the maker's own code for this size, not just the section's colour. */
  coded: boolean;
}

// IV cannulas, ISO 10555
const CANNULA: Record<string, string> = { "16g": "#9aa3ad", "18g": "#167c47", "20g": "#ff93b4", "22g": "#2466cc", "24g": "#ffc71f", "26g": "#7d55d6" };
// needle hubs and butterfly wings, ISO 6009; 24G as on the shop's own photo
const NEEDLE: Record<string, string> = { "21g": "#118a5c", "22g": "#23282f", "23g": "#35b0e0", "24g": "#e3cf3d", "25g": "#f0803c", "26g": "#7a4a2b", "27g": "#a8b0b8", "30g": "#f2dd55" };
// balloon ports of Foley catheters, by Charrière
const FOLEY: Record<number, string> = { 14: "#22a35a", 16: "#f58a2c", 18: "#d02830", 20: "#ffd12e", 22: "#8a55c8", 24: "#2f6fe0" };
// caps of vacuum tubes
const CAP: Record<number, string> = { 157: "#d02830", 158: "#d02830", 159: "#4fb0ee", 160: "#f6c62f", 161: "#6a3bc4", 162: "#118a5c", 163: "#118a5c" };

const codes: Record<number, (key: string) => string | undefined> = {};
for (const id of [24, 25, 26]) codes[id] = (k) => CANNULA[k];
for (const id of [13, 27, 28, 141, 142, 144, 166, 167]) codes[id] = (k) => NEEDLE[k.toLowerCase()];
for (const id of [31, 32, 33]) codes[id] = (k) => FOLEY[parseInt(k, 10)];
for (const id of Object.keys(CAP).map(Number)) codes[id] = () => CAP[id];

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Black or white text, whichever reads better on the colour. */
export const inkOn = (hex: string) => {
  const l = luminance(hex);
  return (l + 0.05) / 0.056 > 1.05 / (l + 0.05) ? DARK : LIGHT;
};
export function mix(a: string, b: string, share: number) {
  const c = [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - share) + parseInt(b.slice(i, i + 2), 16) * share));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const INKS: Record<string, string> = { "#ff93b4": "#33071a", "#ffc71f": "#2b1c00" };
const painted = new Map<string, Paint>();
export function paint(v: Variant): Paint {
  let p = painted.get(v.id);
  if (!p) {
    const code = v.colour ? colourNames[v.colour].hex : codes[v.product.id]?.(v.size?.key ?? "");
    const s = section(v.product.section);
    p = code ? { bg: code, ink: INKS[code] ?? inkOn(code), coded: true } : { bg: s.color, ink: s.ink, coded: false };
    painted.set(v.id, p);
  }
  return p;
}

/* ---------- old addresses and old baskets ---------- */

/** "1-variants.sizes.1ml-nocolor" from the previous site -> "1|1ml|" */
export function fromLegacyId(value: unknown): string | null {
  const m = /^(\d+)(?:-(.+)-([^-]+))?$/.exec(String(value ?? ""));
  if (!m) return null;
  const part = (s: string | undefined, none: string) =>
    !s || s === none || s === "null" ? "" : s.replace(/^variants\.(sizes|colors)\./, "");
  const id = `${m[1]}|${part(m[2], "nosize")}|${part(m[3], "nocolor")}`;
  return variants.has(id) ? id : null;
}
export const LEGACY_CATEGORY: Record<string, SectionKey> = {
  injection: "syr",
  equipment: "glove",
  surgery: "surg",
  hygiene: "linen",
  dressings: "ster",
  lab: "lab",
};
