/** A new page opens at its top, "back" returns to the place it was left at. */
import { useEffect, useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router";

const places = new Map<string, number>();
let page = "";

export function useScrollPlace() {
  const { key, pathname, hash } = useLocation();
  const type = useNavigationType();

  useEffect(() => {
    history.scrollRestoration = "manual";
    const remember = () => places.set(key, window.scrollY);
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, [key]);

  useLayoutEffect(() => {
    let stop = false;
    let tries = 0;
    /** The page may still be loading, so the place is looked for until it exists. */
    const until = (go: () => boolean) => {
      if (stop || go() || ++tries > 60) return;
      requestAnimationFrame(() => until(go));
    };
    const before = page;
    page = pathname.replace(/^\/[^/]*/, "");
    // another language, another size, letters typed into the search: still the same page
    if (type === "REPLACE" && page === before && !hash) return;
    const saved = type === "POP" ? places.get(key) : undefined;
    if (saved !== undefined)
      until(() => {
        window.scrollTo(0, saved);
        return Math.abs(window.scrollY - saved) < 2;
      });
    else if (hash)
      until(() => {
        const el = document.getElementById(decodeURIComponent(hash.slice(1)));
        el?.scrollIntoView();
        return Boolean(el);
      });
    else window.scrollTo(0, 0);

    const touched = () => {
      stop = true;
    };
    window.addEventListener("wheel", touched, { passive: true });
    window.addEventListener("touchstart", touched, { passive: true });
    return () => {
      stop = true;
      window.removeEventListener("wheel", touched);
      window.removeEventListener("touchstart", touched);
    };
    // the key changes on every step, also to the same address
  }, [key, pathname, hash, type]);
}
