/** Live prices, stock and shop settings from the server. */
import { useEffect } from "react";
import { api } from "@/lib/api";
import type { Product, Variant } from "@/lib/catalog";
import { variants, variantsOf } from "@/lib/catalog";
import { createStore, load, save } from "@/lib/store";

export type Provider = "payme" | "click" | "uzum";
export interface StockRow {
  /** quantity in the warehouse */
  q: number;
  /** own price, when it differs from the catalog */
  p?: number;
  /** taken off sale */
  off?: 1 | boolean;
}
interface Shop {
  /** false until the server has answered at least once */
  live: boolean;
  items: Record<string, StockRow>;
  minOrder: number;
  payments: Provider[];
  bot: string | null;
  mail: boolean;
  /** Company details are filled in, so the PDF of an order is an invoice, not just a request. */
  invoice: boolean;
  /** Who sells, once the details are typed in by a manager. */
  company: { name: string; inn: string; address: string } | null;
  /** The address for visitors. */
  office: string;
}

const CACHE = "mc_shop";
const empty: Shop = { live: false, items: {}, minOrder: 500_000, payments: [], bot: null, mail: false, invoice: false, company: null, office: "" };
const store = createStore<Shop>({ ...empty, ...load<Partial<Shop>>(CACHE, {}), live: false });

let loaded = 0;
let busy: Promise<void> | null = null;
export function loadShop(force = false) {
  if (busy) return busy;
  if (!force && Date.now() - loaded < 60_000) return Promise.resolve();
  busy = Promise.all([
    api<{ items: Record<string, StockRow> }>("/api/stock/public"),
    api<Omit<Shop, "live" | "items">>("/api/shop/config"),
  ])
    .then(([stock, config]) => {
      loaded = Date.now();
      const next = { ...empty, ...config, live: true, items: stock.items };
      store.set(next);
      save(CACHE, next);
    })
    .catch(() => {
      /* the shop keeps working on catalog prices; checkout will tell if the server is down */
    })
    .finally(() => {
      busy = null;
    });
  return busy;
}

export function useShopUpdates() {
  useEffect(() => {
    void loadShop();
    const back = () => document.visibilityState === "visible" && void loadShop();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
}

export const shop = store.get;
export const useShop = store.use;
export const priceOf = (v: Variant, s: Shop = store.get()) => s.items[v.id]?.p ?? v.base;
export const priceById = (id: string, s: Shop = store.get()) => {
  const v = variants.get(id);
  return v ? priceOf(v, s) : 0;
};

export type Availability = "stock" | "order" | "off";
export function availability(v: Variant, s: Shop = store.get()): Availability {
  const row = s.items[v.id];
  if (row?.off) return "off";
  return row && row.q > 0 ? "stock" : "order";
}
export const inStock = (v: Variant, s: Shop = store.get()) => (s.items[v.id]?.off ? 0 : (s.items[v.id]?.q ?? 0));

/** Lowest price of a product and whether its variants cost differently. */
export function priceRange(p: Product, s: Shop = store.get()) {
  let min = Infinity;
  let max = 0;
  for (const v of variantsOf(p)) {
    const n = priceOf(v, s);
    if (n < min) min = n;
    if (n > max) max = n;
  }
  return { min, varies: min !== max };
}
/** New prices that came back with an answer to an order. */
export function applyQuote(items: { id: string; price: number | null }[]) {
  const s = store.get();
  const next = { ...s.items };
  for (const i of items) if (i.price != null) next[i.id] = { ...(next[i.id] ?? { q: 0 }), p: i.price };
  store.set({ ...s, items: next });
}
