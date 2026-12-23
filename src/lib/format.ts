import type { CSSProperties } from "react";
import type { Lang } from "./catalog";

const THIN = "\u202f";
const NBSP = "\u00a0";

/** 374120 -> "374 120" */
export const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, THIN);

const CURRENCY: Record<Lang, string> = { ru: "сум", uz: "so‘m", en: "UZS" };
export const money = (n: number, lang: Lang) => fmt(n) + NBSP + CURRENCY[lang];

/** Russian needs three forms: 1 товар, 2 товара, 5 товаров. */
export function plural(n: number, one: string, few: string, many: string) {
  const d = n % 10;
  const h = n % 100;
  return d === 1 && h !== 11 ? one : d > 1 && d < 5 && (h < 12 || h > 14) ? few : many;
}

/** Digits typed into a quantity field; the server takes up to 100 000. */
export const readQty = (text: string) => Math.min(99999, parseInt(text.replace(/\D/g, "") || "0", 10));

const MONTHS: Record<Lang, string[]> = {
  ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  uz: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tashkent",
  day: "numeric",
  month: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Dates in Tashkent time, whatever the clock of the visitor says. */
export function dateText(value: string | number | Date, lang: Lang, time = true) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const p = Object.fromEntries(parts.formatToParts(date).map((x) => [x.type, x.value]));
  const now = Object.fromEntries(parts.formatToParts(new Date()).map((x) => [x.type, x.value]));
  const month = MONTHS[lang][Number(p.month) - 1];
  const day = lang === "uz" ? `${p.day}-${month}` : `${p.day}${NBSP}${month}`;
  const year = p.year === now.year ? "" : `${NBSP}${p.year}`;
  return `${day}${year}${time ? `, ${p.hour}:${p.minute}` : ""}`;
}

/* ---------- phones ---------- */

/** National digits of an Uzbek number, or the digits as typed for a foreign one. */
export function phoneDigits(text: string) {
  let d = text.replace(/\D/g, "");
  if (/^\s*(\+|00)/.test(text)) {
    d = d.replace(/^00/, "");
    if (!d.startsWith("998")) return { national: "", foreign: d };
    d = d.slice(3);
  }
  // the code written without a plus, or once more after "+998"
  while (d.length > 9 && d.startsWith("998")) d = d.slice(3);
  if (d.length === 10 && d.startsWith("8")) d = d.slice(1);
  return { national: d.slice(0, 9), foreign: "" };
}

/** "901234567" -> "+998 90 123-45-67", also for a number that is still being typed. */
export function formatPhone(text: string) {
  const { national: n, foreign } = phoneDigits(text);
  if (foreign) return `+${foreign.slice(0, 15)}`;
  if (!n) return "";
  return "+998 " + [n.slice(0, 2), n.slice(2, 5)].filter(Boolean).join(" ") + (n.length > 5 ? `-${n.slice(5, 7)}` : "") + (n.length > 7 ? `-${n.slice(7, 9)}` : "");
}
export const phoneReady = (text: string) => {
  const { national, foreign } = phoneDigits(text);
  return national.length === 9 || foreign.length >= 10;
};
/** The number while it is being typed: a character that was just deleted is not written back. */
export const typePhone = (text: string, before: string) =>
  text.length < before.length ? text : formatPhone(text) || text.replace(/[^\d+]/g, "");

/** Letters in the longest piece that cannot be broken: `--n` of a big headline, so that it fits a phone. */
export const unbroken = (text: string) => ({ "--n": Math.max(...text.split(/[ \n]/).map((piece) => piece.length)) }) as CSSProperties;
