import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useLang } from "@/state/lang";
import { Cross } from "./icons";

/** A window over the page: closes with the cross, with Esc and by a press outside. */
export function Window({ label, className = "", close, children }: { label: string; className?: string; close: () => void; children: ReactNode }) {
  const { t } = useLang();
  const ref = useRef<HTMLDialogElement>(null);
  const outside = useRef(false);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    // the browser picks the cross; a field is better, but on a phone it would raise the keyboard
    const field = matchMedia("(hover: hover)").matches && el.querySelector<HTMLElement>("input:not([tabindex='-1']), textarea");
    (field || el).focus({ preventScroll: true });
    document.body.classList.add("still");
    return () => document.body.classList.remove("still");
  }, []);
  return (
    <dialog
      ref={ref}
      className={`window ${className}`}
      tabIndex={-1}
      aria-label={label}
      onClose={close}
      onPointerDown={(e) => {
        outside.current = e.target === e.currentTarget;
      }}
      onClick={(e) => e.target === e.currentTarget && outside.current && close()}
    >
      <div className="window-in">
        <button className="icon-btn window-x" type="button" aria-label={t.nav.close} onClick={close}>
          <Cross />
        </button>
        {children}
      </div>
    </dialog>
  );
}
