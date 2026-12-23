import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { getOrder } from "@/lib/orders";
import type { Order } from "@/lib/orders";
import { useUser } from "@/state/session";

const CHECK = 5000;
const CHECKS = 48;

/** An order that keeps itself fresh: when the page is opened again, and while a payment is awaited. */
export function useOrder(id: string, key?: string) {
  const user = useUser();
  const [state, setState] = useState<{ order?: Order; error?: "missing" | "failed" }>({});
  const put = useCallback((order: Order) => setState({ order }), []);
  const load = useCallback(async () => {
    try {
      put(await getOrder(id, key));
    } catch (e) {
      const gone = e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429;
      // a lost connection does not take away what is already on the screen
      setState((s) => (gone ? { error: "missing" } : s.order ? s : { error: "failed" }));
    }
  }, [id, key, put]);

  // once more after logging in: without its key an order opens only for its owner
  useEffect(() => {
    void load();
  }, [load, user?.id]);

  useEffect(() => {
    const back = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);

  const { order } = state;
  const awaited = Boolean(order && order.payment.provider !== "invoice" && order.payment.canPay);
  useEffect(() => {
    if (!awaited) return;
    let left = CHECKS;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (left-- > 0) void load();
      else clearInterval(timer);
    }, CHECK);
    return () => clearInterval(timer);
  }, [awaited, load]);

  return { ...state, awaited, put, load };
}
