import { api, API_URL } from "./api";
import { DARK, LIGHT, variantName, variants } from "./catalog";
import type { Lang, Unit } from "./catalog";
import type { Dict } from "@/locales/ru";
import { box } from "@/state/box";
import type { Lines } from "@/state/box";
import { availability } from "@/state/shop";
import type { Provider } from "@/state/shop";

export type Status = "new" | "confirmed" | "shipped" | "delivered" | "cancelled" | "unfinished";
export const PATH: Status[] = ["new", "confirmed", "shipped", "delivered"];
/** Every status has its colour, so an order is read before its words are. */
export const STATUS_PAINT: Record<Status, { bg: string; ink: string }> = {
  new: { bg: "#0f5b47", ink: LIGHT },
  confirmed: { bg: "#2242e6", ink: LIGHT },
  shipped: { bg: "#ffc21a", ink: DARK },
  delivered: { bg: "#86d3bd", ink: DARK },
  cancelled: { bg: "#dfe3e9", ink: DARK },
  unfinished: { bg: "#dfe3e9", ink: DARK },
};
export const PROVIDERS: Record<Provider, string> = { payme: "Payme", click: "Click", uzum: "Uzum" };

export interface OrderItem {
  /** null when the product has left the catalog */
  id: string | null;
  name: string;
  unit: Unit;
  quantity: number;
  price: number;
  /** Not everything was in the warehouse when the order was made. */
  toOrder: boolean;
}
export interface Order {
  id: string;
  key: string;
  number: string;
  createdAt: string;
  locale: Lang;
  status: Status;
  history: { status: Status | "paid" | "unpaid" | "refunded"; at: string }[];
  payment: {
    provider: Provider | "invoice";
    status: "pending" | "processing" | "completed" | "cancelled" | "failed" | "refunded";
    paidAt: string | null;
    canPay: boolean;
    /** Every line has a fiscal code, so the order can be paid by card. */
    online: boolean;
    receipt: string | null;
  };
  canCancel: boolean;
  total: number;
  items: OrderItem[];
  customer: { name: string; phone: string; address: string; company: string; inn: string; comment: string };
}

export const getOrder = (id: string, key?: string) => api<{ order: Order }>(`/api/orders/${id}${key ? `?k=${key}` : ""}`, { guestOk: true }).then((r) => r.order);
export const invoiceUrl = (o: Pick<Order, "id" | "key">, lang: Lang) => `${API_URL}/api/orders/${o.id}/invoice.pdf?k=${o.key}&lang=${lang}`;
export const orderPath = (o: Pick<Order, "id" | "key">) => `/order/${o.id}/${o.key}`;
export const isActive = (o: Order) => o.status === "new" || o.status === "confirmed" || o.status === "shipped";
export const itemName = (i: OrderItem, lang: Lang) => (i.id && variants.has(i.id) ? variantName(variants.get(i.id)!, lang) : i.name);

/** Puts an old order into the box again, without the goods that are no longer sold. */
export function repeatOrder(o: Order, t: Dict) {
  const lines: Lines = {};
  let gone = 0;
  for (const i of o.items) {
    const v = i.id ? variants.get(i.id) : undefined;
    if (v && availability(v) !== "off") lines[v.id] = (lines[v.id] ?? 0) + i.quantity;
    else gone++;
  }
  box.addAll(lines, gone ? t.order.addedPart(gone) : t.order.added);
}
