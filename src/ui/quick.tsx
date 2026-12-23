/** Opens the "order by a list" window from any place; its code is loaded on the first use. */
import { lazy, Suspense } from "react";
import { createStore } from "@/lib/store";

const Window = lazy(() => import("./QuickWindow"));
const open = createStore<{ text: string; file?: File; pick?: boolean } | null>(null);

export const openQuick = (text = "", extra: { file?: File; pick?: boolean } = {}) => open.set({ text, ...extra });
export const closeQuick = () => open.set(null);

export function QuickOrder() {
  const state = open.use();
  return state && <Suspense fallback={null}><Window {...state} /></Suspense>;
}
