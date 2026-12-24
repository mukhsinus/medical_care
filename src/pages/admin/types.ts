import type { SectionKey, Unit } from "@/lib/catalog";
import type { Order, OrderItem, Status } from "@/lib/orders";

/** An order as managers see it. */
export interface WorkOrder extends Omit<Order, "items" | "history"> {
  items: (OrderItem & { deducted: number })[];
  history: { status: Order["history"][number]["status"]; at: string; by?: "client" | "manager" | "payment" | "system"; note?: string }[];
  managerNote: string;
  userId: string | null;
  stockDeducted: boolean;
  transactionId: string | null;
}
export interface Pages {
  total: number;
  page: number;
  limit: number;
  pages: number;
}
export interface OrderPage {
  orders: WorkOrder[];
  counts: Record<Status, number>;
  pagination: Pages;
}
export interface StockLine {
  id: string;
  name: string;
  section: SectionKey;
  unit: Unit;
  catalogPrice: number;
  /** Own price, when it differs from the catalog. */
  price: number | null;
  /** null: nobody has filled it in yet */
  quantity: number | null;
  isAvailable: boolean;
  /** Has a code for the tax receipt, so it can be paid by card. */
  fiscal: boolean;
}
export type StockPatch = { id: string } & Partial<Pick<StockLine, "quantity" | "price" | "isAvailable">>;
export interface Client {
  _id: string;
  name: string;
  phone: string;
  email?: string;
  role: "user" | "admin";
  addressText?: string;
  address?: { city?: string; street?: string; house?: string };
  company?: string;
  inn?: string;
  createdAt?: string;
}
export interface Company {
  name: string;
  inn: string;
  address: string;
  bank: string;
  account: string;
  mfo: string;
  director: string;
  phone: string;
  vat: string;
  office: string;
}
