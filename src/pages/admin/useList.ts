import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "@/lib/api";
import { sayError } from "@/lib/errors";
import { useLang } from "@/state/lang";

/**
 * A list from the server that is read again every half a minute while the page is open.
 * `keep` may put back what should not disappear under the hands at such a reading.
 */
export function useList<T>(path: string, keep?: (old: T, fresh: T) => T, every = 30_000) {
  const { t } = useLang();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let left = false;
    const load = (first: boolean) =>
      api<T>(path)
        .then((x) => {
          if (left) return;
          setData((old) => (old && !first && keep ? keep(old, x) : x));
          setError("");
        })
        .catch((e) => !left && setError(sayError(e, t)));
    void load(true);
    const look = () => document.visibilityState === "visible" && void load(false);
    const timer = setInterval(look, every);
    // back in the tab after a while: do not wait for the next half a minute
    document.addEventListener("visibilitychange", look);
    return () => {
      left = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [path, every, keep, t]);
  return { data, error, setData };
}

/** Filters live in the address, so a list can be sent to a colleague and "back" works. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const set = (key: string, value: string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== "page") next.delete("page");
        return next;
      },
      { replace: key === "q" },
    );
  return { get: (key: string) => params.get(key) ?? "", set };
}

/** Text of a search field: goes further when the typing stops. */
export function useTyped(value: string, send: (text: string) => void) {
  const [text, setText] = useState(value);
  const timer = useRef(0);
  const type = (next: string) => {
    setText(next);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => send(next.trim()), 300);
  };
  return [text, type] as const;
}
