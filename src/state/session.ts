/** Who is logged in, and what this browser remembers about its owner. */
import { api, ApiError, tokens, whenSignedOut } from "@/lib/api";
import { createStore, load, save } from "@/lib/store";

export interface User {
  id: string;
  name: string;
  phone: string;
  email: string;
  role: "user" | "admin";
  addressText: string;
  company: string;
  inn: string;
  hasPassword: boolean;
  phoneVerified: boolean;
  canSetPassword: boolean;
  /** Telegram is connected, so news and codes come there. */
  telegram?: boolean;
}
export interface Session {
  accessToken: string;
  refreshToken: string;
  user: User;
}

const savedUser = tokens.access || tokens.refresh ? load<User | null>("user", null) : null;
const store = createStore<User | null>(savedUser);
export const useUser = () => store.use();
export const user = store.get;

function put(next: User | null) {
  store.set(next);
  save("user", next);
}
whenSignedOut(() => put(null));
window.addEventListener("storage", (e) => {
  if (e.key !== "user") return;
  tokens.access = localStorage.getItem("token");
  tokens.refresh = localStorage.getItem("refreshToken");
  store.set(load<User | null>("user", null));
});

export function signIn(session: Session) {
  tokens.set(session.accessToken, session.refreshToken);
  put(session.user);
  void claimOrders();
}
export async function signOut() {
  const refreshToken = tokens.refresh;
  tokens.set(null, null);
  put(null);
  save(CONTACT, null);
  await api("/api/auth/logout", { method: "POST", body: { refreshToken } }).catch(() => undefined);
}
/** Fresh details of the person who is logged in; quietly logs out when the session is over. */
export async function reloadUser() {
  if (!tokens.access && !tokens.refresh) return null;
  try {
    const { user: fresh } = await api<{ user: User }>("/api/user/me");
    put(fresh);
    return fresh;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) put(null);
    return store.get();
  }
}
export const updateUser = put;

/* ---------- orders made in this browser without logging in ---------- */

export interface KnownOrder {
  id: string;
  key: string;
}
const ORDERS = "mc_orders";
const known = createStore<KnownOrder[]>(load<KnownOrder[]>(ORDERS, []));
export const useKnownOrders = () => known.use();
export function rememberOrder(order: KnownOrder) {
  const next = [{ id: order.id, key: order.key }, ...known.get().filter((o) => o.id !== order.id)].slice(0, 30);
  known.set(next);
  save(ORDERS, next);
}
export function forgetOrder(id: string) {
  const next = known.get().filter((o) => o.id !== id);
  known.set(next);
  save(ORDERS, next);
}
/** After logging in the orders made as a guest move to the account. */
async function claimOrders() {
  for (const o of known.get())
    try {
      await api(`/api/orders/${o.id}/claim`, { method: "POST", body: { k: o.key } });
      forgetOrder(o.id);
    } catch (e) {
      if (e instanceof ApiError && e.status !== 0 && e.status < 500) forgetOrder(o.id);
    }
  claimed.set(claimed.get() + 1);
}
const claimed = createStore(0);
/** Grows when guest orders have moved to the account, so the list is read again. */
export const useClaimed = () => claimed.use();

/* ---------- who the goods go to: typed once ---------- */

export interface Contact {
  name: string;
  phone: string;
  address: string;
  company: string;
  inn: string;
}
const CONTACT = "mc_contact";
const nobody: Contact = { name: "", phone: "", address: "", company: "", inn: "" };
export function savedContact(): Contact {
  const typed = { ...nobody, ...load<Partial<Contact>>(CONTACT, {}) };
  const u = store.get();
  if (!u) return typed;
  return {
    name: u.name || typed.name,
    phone: u.phone || typed.phone,
    address: u.addressText || typed.address,
    company: u.company || typed.company,
    inn: u.inn || typed.inn,
  };
}
export const saveContact = (c: Contact) => save(CONTACT, c);
