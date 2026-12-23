/**
 * The catalog. data/catalog.json is the only place where goods, sizes, prices and
 * fiscal codes live: this file serves the server, the site build reads the same JSON.
 */
const data = require("../data/catalog.json");

const LANGS = ["ru", "uz", "en"];
const SIZE = "variants.sizes.";
const COLOR = "variants.colors.";

const products = data.products;
const colors = data.colors;
const byId = new Map(products.map((p) => [p.id, p]));

const UNITS = {
  pcs: { ru: "шт", uz: "dona", en: "pcs" },
  pack: { ru: "уп", uz: "qadoq", en: "packs" },
  pair: { ru: "пар", uz: "juft", en: "pairs" },
  roll: { ru: "рул", uz: "rulon", en: "rolls" },
  box: { ru: "кор", uz: "quti", en: "boxes" },
  set: { ru: "компл", uz: "to‘plam", en: "sets" },
};

const lang = (l) => (LANGS.includes(l) ? l : "ru");

/** Text may be one string for all languages or {ru, uz, en}. */
const pick = (text, l) =>
  text == null ? "" : typeof text === "string" ? text : text[lang(l)] || text.ru || "";

/** "variants.sizes.20g" -> "20g". Stock records keep the long form, everything else the short one. */
const shortKey = (key) => {
  if (key == null || key === "" || key === "null") return null;
  const s = String(key);
  return s.startsWith(SIZE) ? s.slice(SIZE.length) : s.startsWith(COLOR) ? s.slice(COLOR.length) : s;
};
const fullSize = (key) => (key ? SIZE + shortKey(key) : null);
const fullColor = (key) => (key ? COLOR + shortKey(key) : null);

/** Old carts and orders keep one string: "24-variants.sizes.20g-nocolor". */
function parseLegacyId(value) {
  const m = /^(\d+)(?:-(.+)-([^-]+))?$/.exec(String(value ?? ""));
  if (!m) return null;
  return {
    productId: Number(m[1]),
    size: !m[2] || m[2] === "nosize" ? null : shortKey(m[2]),
    color: !m[3] || m[3] === "nocolor" ? null : shortKey(m[3]),
  };
}

const variantId = ({ productId, size, color }) => [productId, size || "", color || ""].join("|");

/**
 * Resolve an ordered line to a real product variant.
 * Returns null when the product, the size or the colour does not exist.
 */
function findVariant(line) {
  let { productId, size, color } = line || {};
  if (typeof productId === "string" && productId.includes("-")) {
    const old = parseLegacyId(productId);
    if (!old) return null;
    productId = old.productId;
    size = size || old.size;
    color = color || old.color;
  }
  const product = byId.get(Number(productId));
  if (!product) return null;

  const sizeKey = shortKey(size);
  const colorKey = shortKey(color);
  let sizeRow = null;
  if (product.sizes) {
    sizeRow = product.sizes.find((s) => s.key === sizeKey);
    if (!sizeRow) return null;
  } else if (sizeKey) return null;
  if (product.colors) {
    if (!product.colors.some((c) => c.key === colorKey)) return null;
  } else if (colorKey) return null;

  return {
    id: variantId({ productId: product.id, size: sizeRow && sizeRow.key, color: product.colors && colorKey }),
    product,
    productId: product.id,
    size: sizeRow ? sizeRow.key : null,
    color: product.colors ? colorKey : null,
    price: sizeRow && sizeRow.price != null ? sizeRow.price : product.price,
    ikpu: (sizeRow && sizeRow.ikpu) || product.ikpu || null,
    packageCode: (sizeRow && sizeRow.package) || product.package || null,
    vat: product.vat != null ? product.vat : 12,
    unit: product.unit || "pcs",
    pack: (sizeRow && sizeRow.pack) || product.pack || null,
    sizeName: sizeRow ? sizeRow.name : null,
    colorName: product.colors ? colors[colorKey] : null,
  };
}

/** Every sellable variant, in catalog order. */
function allVariants() {
  const out = [];
  for (const p of products)
    for (const s of p.sizes || [null])
      for (const c of p.colors || [null])
        out.push(findVariant({ productId: p.id, size: s && s.key, color: c && c.key }));
  return out;
}

const variantName = (v, l) =>
  [pick(v.product.name, l), pick(v.sizeName, l), v.colorName ? pick(v.colorName, l).toLowerCase() : ""]
    .filter(Boolean)
    .join(", ");

const unitName = (unit, l) => pick(UNITS[unit] || UNITS.pcs, l);

module.exports = {
  LANGS,
  products,
  colors,
  lang,
  pick,
  shortKey,
  fullSize,
  fullColor,
  parseLegacyId,
  variantId,
  findVariant,
  allVariants,
  variantName,
  unitName,
};
