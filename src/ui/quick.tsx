/** Opens the "order by a list" window from any place; its code is loaded on the first use. */
import { soon } from "@/lib/part";
import { createStore } from "@/lib/store";
import { useCode } from "./useCode";

const code = soon(() => import("./QuickWindow"));
const open = createStore<{ text: string; pick?: boolean } | null>(null);

/** `pick` puts the button for a file first. */
export const openQuick = (text = "", extra: { pick?: boolean } = {}) => open.set({ text, ...extra });
export const closeQuick = () => open.set(null);

export function QuickOrder() {
  const state = open.use();
  const Window = useCode(Boolean(state), code, closeQuick);
  return state && Window && <Window {...state} />;
}
