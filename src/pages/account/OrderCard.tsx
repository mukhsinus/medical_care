import { dateText, formatPhone, money } from "@/lib/format";
import { orderPath, PATH, STATUS_PAINT } from "@/lib/orders";
import type { Order } from "@/lib/orders";
import { L, useLang } from "@/state/lang";
import { Arrow } from "@/ui/icons";
import { Way } from "@/ui/Way";

/** An order on its way: one look at the colour and the box is enough. */
export function OrderCard({ order }: { order: Order }) {
  const { t, lang } = useLang();
  const { bg, ink } = STATUS_PAINT[order.status];
  const at = PATH.indexOf(order.status);
  const paid = order.payment.status === "completed";
  return (
    <L className="ocard" to={orderPath(order)} style={{ background: bg, color: ink }}>
      <span className="ocard-top">
        <b>
          {t.order.title} <span className="nw">{order.number}</span> {paid && order.status === "new" ? t.order.headlinePaid : t.order.headline[order.status]}
        </b>
        <b className="nw">{money(order.total, lang)}</b>
      </span>
      {at >= 0 ? <Way at={at} stops={PATH.map((s) => t.order.status[s])} /> : <span>{dateText(order.createdAt, lang)}</span>}
      <span className="ocard-next">
        <span>{t.order.next[order.status](formatPhone(order.customer.phone))}</span>
        <span className="go">
          {t.account.details} <Arrow />
        </span>
      </span>
    </L>
  );
}
