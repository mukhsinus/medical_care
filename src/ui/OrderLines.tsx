import type { CSSProperties } from "react";
import { paint, variants } from "@/lib/catalog";
import { fmt, money } from "@/lib/format";
import { itemName } from "@/lib/orders";
import type { OrderItem } from "@/lib/orders";
import { L, useLang } from "@/state/lang";

/** What was ordered, in the colours of the goods. */
export function OrderLines({ items }: { items: OrderItem[] }) {
  const { t, lang } = useLang();
  return (
    <ul className="olines">
      {items.map((i, n) => {
        const v = i.id ? variants.get(i.id) : undefined;
        const { bg, ink } = v ? paint(v) : { bg: "#eef0f3", ink: "#0b1420" };
        const name = itemName(i, lang);
        return (
          <li key={n} className="oline" style={{ background: bg, color: ink } as CSSProperties}>
            {v ? (
              <L className="oline-name" to={`/catalog/${v.product.id}?v=${encodeURIComponent(v.id)}`}>
                {name}
              </L>
            ) : (
              <span className="oline-name">{name}</span>
            )}
            <small>
              {t.count(i.quantity, i.unit)} × {money(i.price, lang)}
              {i.toOrder && `, ${t.order.toOrder}`}
              {!v && `, ${t.order.gone}`}
            </small>
            <b>{fmt(i.price * i.quantity)}</b>
          </li>
        );
      })}
    </ul>
  );
}
