/**
 * Parts of the site that are loaded on demand: pages, windows, languages.
 * Two things can go wrong on the way: the connection drops, or a new version
 * goes live and the files this tab knows about are gone.
 */
import { lazy } from "react";
import type { ComponentType } from "react";

const own = document.querySelector("script[type=module][src]")?.getAttribute("src") ?? "";

/** True when a newer version of the site is live. */
async function outdated() {
  try {
    const page = await fetch("/", { cache: "no-store" });
    return page.ok && own !== "" && !(await page.text()).includes(own);
  } catch {
    return false;
  }
}

/** An outdated tab is loaded anew; after a lost connection the part is asked for once more. */
export async function part<T>(get: () => Promise<T>): Promise<T> {
  try {
    return await get();
  } catch {
    if (await outdated()) {
      location.reload();
      return new Promise<T>(() => {}); // this page is about to go, nothing more to show
    }
    await new Promise((done) => setTimeout(done, 1200));
    return get();
  }
}

type Module<P> = { default: ComponentType<P> };
const early: (() => Promise<unknown>)[] = [];

/** `soon`: a part that most clients need. It is fetched quietly after the first page is ready. */
export function soon<T>(get: () => Promise<T>) {
  early.push(get);
  return get;
}
export const lazyPart = <P>(get: () => Promise<Module<P>>) => lazy(() => part(get));

/** One after another and without haste, so that the page in front stays quick. */
export function loadEarly() {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return () => {};
  let stop = false;
  const timer = setTimeout(async () => {
    for (const get of early) {
      if (stop) return;
      await get().catch(() => {});
    }
  }, 2500);
  return () => {
    stop = true;
    clearTimeout(timer);
  };
}
