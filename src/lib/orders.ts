import { api, API_URL } from "./api";
import { variants } from "./catalog";
import type { Lang, Unit } from "./catalog";
import type { Lines } from "@/state/box";
import type { Provider } from "@/state/shop";

export type Status = "new" | "confirmed" | "shipped" | "delivered" | "cancelled" | "unfinished";
export const PATH: Status[] = ["new", "confirmed", "shipped", "delivered"];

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

export const getOrder = (id: string, key?: string) => api<{ order: Order }>(`/api/orders/${id}${key ? `?k=${key}` : ""}`).then((r) => r.order);
export const invoiceUrl = (o: Order, lang: Lang) => `${API_URL}/api/orders/${o.id}/invoice.pdf?k=${o.key}&lang=${lang}`;
/** The goods of an order that are still sold, ready to be put into the box again. */
export function repeatable(o: Order): Lines {
  const lines: Lines = {};
  for (const i of o.items) if (i.id && variants.has(i.id)) lines[i.id] = (lines[i.id] ?? 0) + i.quantity;
  return lines;
}
