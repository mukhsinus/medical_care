/** Pictures drawn for the site: section renders, the big colour scenes and the goods for the box. */
import type { SectionKey, Variant } from "./catalog";

const files = import.meta.glob<string>("../assets/design/*.webp", { eager: true, query: "?url", import: "default" });
const art = (name: string) => files[`../assets/design/${name}.webp`];

export const renderTall = (key: SectionKey) => art(key);
export const renderWide = (key: SectionKey) => art(`${key}_h`);

/** Big scenes with a coloured cannula: 18G...26G, wide and for phones. */
export const SCENES: Record<string, { color: string; ink: string; wide: string; tall: string }> = Object.fromEntries(
  [
    ["18g", "#167c47", "#ffffff"],
    ["20g", "#ff93b4", "#33071a"],
    ["22g", "#2466cc", "#ffffff"],
    ["24g", "#ffc71f", "#2b1c00"],
    ["26g", "#7d55d6", "#ffffff"],
  ].map(([g, color, ink]) => [g, { color, ink, wide: art(`f_g${g.slice(0, 2)}`), tall: art(`p_g${g.slice(0, 2)}`) }]),
);

/** A thing that lies in the box: picture and its size in a box 620 wide and 520 high. */
export interface Sprite {
  src: string;
  w: number;
  h: number;
  filter?: string;
}
const S = (name: string, w: number, h: number, filter?: string): Sprite => ({ src: art(`s_${name}`), w, h, filter });
export const SPRITES = {
  insulin: S("insulin", 36, 186),
  syringe: S("syr", 50, 180),
  "16g": S("cank", 58, 180),
  "18g": S("cang", 58, 180),
  "20g": S("canp", 58, 180),
  "22g": S("canb", 58, 180),
  "24g": S("cany", 58, 180),
  "26g": S("canv", 58, 180),
  glove: S("glove", 100, 166),
  bandage: S("gauze", 88, 92),
  gauze: S("gauze2", 86, 93),
  violet: S("tubev", 35, 168),
  red: S("tuber", 35, 168),
  yellow: S("tubey", 35, 168),
  green: S("tubeg", 35, 168),
  blue: S("tubeb", 35, 168),
  scalpel: S("scal", 26, 190),
  bottle: S("bottle", 44, 180),
  sharps: S("sharps", 86, 126),
  pouch: S("pouch", 45, 166),
  jar: S("jar", 64, 118),
  roll: S("roll", 50, 170),
  mask: S("mask", 134, 82),
} satisfies Record<string, Sprite>;
type SpriteName = keyof typeof SPRITES;

/** The glove was drawn blue; the other colours are made from it. */
const GLOVES: Record<string, string> = {
  white: "grayscale(1) brightness(2.35) contrast(.8)",
  black: "grayscale(1) brightness(.5) contrast(1.1)",
  pink: "hue-rotate(104deg) brightness(1.5) saturate(.85)",
  lightPink: "hue-rotate(104deg) brightness(1.75) saturate(.6)",
  purple: "hue-rotate(38deg) brightness(1.05)",
  lightBlue: "hue-rotate(-28deg) brightness(1.7) saturate(.75)",
};

const BY_ID: Record<number, SpriteName> = {
  13: "insulin", 29: "22g", 30: "scalpel", 35: "pouch", 45: "pouch", 46: "pouch", 47: "scalpel", 48: "scalpel",
  56: "bandage", 57: "bandage", 58: "bandage", 59: "bandage", 60: "bandage", 61: "bandage", 62: "bandage", 63: "bandage",
  68: "roll", 69: "roll", 70: "roll", 73: "mask", 74: "mask", 75: "mask", 76: "mask", 77: "mask", 78: "mask", 79: "mask", 156: "mask",
  83: "scalpel", 84: "scalpel", 85: "22g", 86: "pouch", 87: "gauze", 96: "jar", 104: "bottle", 105: "bottle", 106: "sharps",
  107: "sharps", 132: "roll", 133: "roll", 137: "roll", 139: "roll", 140: "roll", 145: "jar", 146: "jar", 147: "bandage", 155: "pouch",
  157: "red", 158: "red", 159: "blue", 160: "yellow", 161: "violet", 162: "green", 163: "green", 164: "violet", 165: "violet",
  166: "22g", 167: "insulin", 168: "red", 169: "insulin", 170: "insulin", 171: "insulin", 172: "insulin", 174: "22g", 175: "insulin",
  178: "jar", 179: "jar", 180: "jar", 181: "insulin",
};
for (const id of [123, 124, 125, 126, 127, 128, 129, 130, 131]) BY_ID[id] = "sharps";

const BY_SECTION: Record<SectionKey, SpriteName> = {
  syr: "syringe", iv: "22g", air: "insulin", glove: "glove", linen: "roll", gauze: "gauze", surg: "roll",
  uro: "24g", gyn: "pouch", diag: "jar", disinf: "bottle", ster: "pouch", lab: "jar", dent: "pouch",
};

export function spriteOf(v: Variant): Sprite {
  const { id, section } = v.product;
  const size = v.size?.key.toLowerCase() ?? "";
  if (id >= 24 && id <= 28) {
    const wing: Record<string, SpriteName> = { "21g": "18g", "23g": "22g", "25g": "24g" };
    return SPRITES[(id > 26 ? (wing[size] ?? "26g") : size) as SpriteName] ?? SPRITES["22g"];
  }
  if (section === "syr" && (/^1ml|^0p/.test(size) || (id >= 8 && id <= 10))) return SPRITES.insulin;
  if (id >= 182 && id <= 186) return SPRITES.mask;
  const sprite: Sprite = SPRITES[BY_ID[id] ?? BY_SECTION[section]];
  return sprite === SPRITES.glove && v.colour && GLOVES[v.colour] ? { ...sprite, filter: GLOVES[v.colour] } : sprite;
}
