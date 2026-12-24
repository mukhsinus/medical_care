/** Opens the "new password" window over any page; its code is loaded on the first use. */
import { createStore } from "@/lib/store";
import { useUser } from "@/state/session";
import { useCode } from "./useCode";

const code = () => import("./PasswordWindow");
/** `cleared`: the old password is gone because the number was confirmed; `link`: came by a one-time link. */
export type Why = "cleared" | "link";
const asked = createStore<Why | null>(null);
export const offerPassword = asked.set;
const close = () => asked.set(null);

export function PasswordOffer() {
  const why = asked.use();
  const user = useUser();
  const Window = useCode(Boolean(why && user), code, close);
  return why && user && Window && <Window why={why} user={user} close={close} />;
}
