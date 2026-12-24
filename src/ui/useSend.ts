import { useRef, useState } from "react";
import { sayError } from "@/lib/errors";
import { useLang } from "@/state/lang";

/** One request at a time, with the state of its button and the words about an error. */
export function useSend() {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const send = async (job: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (e) {
      setError(sayError(e, t));
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { busy, error, setError, send };
}
