/** The box: what the client is going to order. Kept in the browser and shared between tabs. */
import { fromLegacyId, variants } from "@/lib/catalog";
import { createStore, load, save } from "@/lib/store";
import { priceById, shop, useShop } from "./shop";

export type Lines = Record<string, number>;
const KEY = "mc_box";

function restore(): Lines {
  const saved = load<Lines | null>(KEY, null);
  if (saved) return clean(saved);
  // baskets left from the previous version of the site
  const old = load<{ product?: { id?: string }; quantity?: number }[] | null>("app_cart_v1", null);
  const out: Lines = {};
  if (Array.isArray(old))
    for (const row of old) {
      const id = fromLegacyId(row?.product?.id);
      if (id && Number(row.quantity) > 0) out[id] = (out[id] ?? 0) + Number(row.quantity);
    }
  save("app_cart_v1", null);
  return out;
}
const clean = (lines: Lines) =>
  Object.fromEntries(Object.entries(lines).filter(([id, n]) => variants.has(id) && Number.isInteger(n) && n > 0));

const store = createStore<Lines>(restore());
/** Grows on every change made with a button: the box in the header jumps. */
const bumps = createStore(0);
/** The line at the bottom of the screen: with `lines` there is something to put back. */
const undo = createStore<{ lines?: Lines; text: string } | null>(null);
export const say = (text: string) => undo.set({ text });

function commit(next: Lines) {
  store.set(next);
  save(KEY, next);
}
window.addEventListener("storage", (e) => {
  if (e.key === KEY) store.set(clean(load<Lines>(KEY, {})));
});

export const box = {
  get: store.get,
  set(id: string, quantity: number) {
    const n = Math.max(0, Math.min(99999, Math.floor(quantity) || 0));
    const now = store.get();
    if ((now[id] ?? 0) === n) return;
    const next = { ...now };
    if (n) next[id] = n;
    else delete next[id];
    commit(next);
  },
  add(id: string, quantity: number) {
    this.set(id, (store.get()[id] ?? 0) + quantity);
    bumps.set(bumps.get() + 1);
  },
  /** Several lines at once; `text` is shown with an "undo" button. */
  addAll(lines: Lines, text = "") {
    const before = store.get();
    const next = { ...before };
    for (const [id, n] of Object.entries(clean(lines))) next[id] = Math.min(99999, (next[id] ?? 0) + n);
    commit(next);
    bumps.set(bumps.get() + 1);
    if (text) undo.set({ lines: before, text });
  },
  clear(text = "") {
    const before = store.get();
    commit({});
    if (text) undo.set({ lines: before, text });
  },
  remove(id: string, text: string) {
    const before = store.get();
    this.set(id, 0);
    undo.set({ lines: before, text });
  },
  undo() {
    const last = undo.get();
    if (last?.lines) commit(last.lines);
    undo.set(null);
  },
  forgetUndo: () => undo.set(null),
};

export const useQty = (id: string) => store.use((lines) => lines[id] ?? 0);
export const useLines = () => store.use();
export const useBumps = () => bumps.use();
export const useUndo = () => undo.use();

export function totals(lines: Lines, s = shop()) {
  const sum = Object.entries(lines).reduce((a, [id, n]) => a + priceById(id, s) * n, 0);
  const left = Math.max(0, s.minOrder - sum);
  return { sum, left, min: s.minOrder, ok: sum > 0 && left === 0, part: Math.min(1, sum / s.minOrder), empty: sum === 0 };
}
export function useTotals() {
  const lines = useLines();
  const s = useShop();
  return totals(lines, s);
}

/* ---------- one press of the button, one order ---------- */

const TRY = "mc_try";
function shortHash(text: string) {
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    b = (Math.imul(b, 33) + text.charCodeAt(i)) | 0;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
/**
 * If the answer to an order was lost on the way, the same press repeated must not make a
 * second order. The name of the request stays the same until something in the order changes.
 */
export function requestId(order: unknown) {
  let own = load(TRY, "");
  if (!own) {
    own = [...crypto.getRandomValues(new Uint8Array(12))].map((n) => n.toString(16).padStart(2, "0")).join("");
    save(TRY, own);
  }
  return `${own}-${shortHash(JSON.stringify(order))}`;
}
export const orderIsMade = () => save(TRY, null);
