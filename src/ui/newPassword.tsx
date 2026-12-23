/** Opens the "new password" window over any page; its code is loaded on the first use. */
import { lazy, Suspense } from "react";
import { createStore } from "@/lib/store";
import { useUser } from "@/state/session";

const Window = lazy(() => import("./PasswordWindow"));
/** `cleared`: the old password is gone because the number was confirmed; `link`: came by a one-time link. */
export type Why = "cleared" | "link";
const asked = createStore<Why | null>(null);
export const offerPassword = asked.set;

export function PasswordOffer() {
  const why = asked.use();
  const user = useUser();
  return why && user && <Suspense fallback={null}><Window why={why} user={user} close={() => asked.set(null)} /></Suspense>;
}
