import { useSyncExternalStore } from "react";

const phone = matchMedia("(max-width: 760px)");
const listen = (fn: () => void) => {
  phone.addEventListener("change", fn);
  return () => phone.removeEventListener("change", fn);
};
/** A phone-wide screen, where some things are arranged in another way. */
export const useNarrow = () => useSyncExternalStore(listen, () => phone.matches);
