import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { part } from "@/lib/part";
import { say } from "@/state/box";
import { useLang } from "@/state/lang";

/** The code of a window, loaded on the first use. Without a connection the window stays closed and a line says why. */
export function useCode<P>(needed: boolean, get: () => Promise<{ default: ComponentType<P> }>, close: () => void) {
  const { t } = useLang();
  const [code, setCode] = useState<ComponentType<P> | null>(null);
  const missing = needed && !code;
  const failed = t.errors.noNet;
  useEffect(() => {
    if (!missing) return;
    let gone = false;
    part(get).then(
      (m) => !gone && setCode(() => m.default),
      () => {
        if (gone) return;
        close();
        say(failed);
      },
    );
    return () => {
      gone = true;
    };
  }, [missing, get, close, failed]);
  return code;
}
