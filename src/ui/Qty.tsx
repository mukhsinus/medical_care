import { useState } from "react";
import type { KeyboardEvent } from "react";
import { variants } from "@/lib/catalog";
import { readQty } from "@/lib/format";
import { stepOf } from "@/lib/goods";
import { box, useQty } from "@/state/box";
import { useLang } from "@/state/lang";
import { availability, useShop } from "@/state/shop";

/**
 * A quantity that goes straight into the box. Enter moves on to the next field of the
 * same group, like in a table; the up and down arrows change the number.
 */
export function QtyInput({ id, label, className = "", empty = "+" }: { id: string; label: string; className?: string; empty?: string }) {
  const n = useQty(id);
  const [text, setText] = useState<string | null>(null);
  const shop = useShop();
  const v = variants.get(id)!;
  const off = availability(v, shop) === "off";

  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    const step = stepOf(v, shop);
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.max(0, n + (e.key === "ArrowUp" ? step : -step));
      setText(next ? String(next) : "");
      box.set(id, next);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const all = [...document.querySelectorAll<HTMLInputElement>("input[data-qty]:not(:disabled)")];
      const next = all[all.indexOf(e.currentTarget) + 1];
      if (next) next.focus();
      else e.currentTarget.blur();
    }
  };
  return (
    <input
      className={className}
      data-qty=""
      data-on={n > 0}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={6}
      disabled={off}
      placeholder={off ? "—" : empty}
      aria-label={label}
      value={text ?? (n ? String(n) : "")}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => setText(null)}
      onChange={(e) => {
        const next = readQty(e.target.value);
        setText(next ? String(next) : "");
        box.set(id, next);
      }}
      onKeyDown={keys}
    />
  );
}

/** − 20 + */
export function Stepper({ id, name }: { id: string; name: string }) {
  const { t } = useLang();
  const n = useQty(id);
  const shop = useShop();
  const v = variants.get(id)!;
  const step = stepOf(v, shop);
  const off = availability(v, shop) === "off";
  return (
    <div className="stepper">
      <button type="button" aria-label={t.goods_.minus(name)} disabled={!n} onClick={() => box.set(id, n > step ? n - step : 0)}>
        −
      </button>
      <QtyInput id={id} label={t.goods_.qty(name)} empty="0" />
      <button type="button" aria-label={t.goods_.plus(name)} disabled={off} onClick={() => box.add(id, step)}>
        +
      </button>
    </div>
  );
}
