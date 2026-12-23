import type { CSSProperties, ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { LIGHT } from "@/lib/catalog";
import { dateText, formatPhone, money } from "@/lib/format";
import { useHead } from "@/lib/head";
import { isActive, PATH, PROVIDERS, repeatOrder, STATUS_PAINT } from "@/lib/orders";
import type { Order } from "@/lib/orders";
import { L, useLang } from "@/state/lang";
import { useUser } from "@/state/session";
import { Back, Repeat } from "@/ui/icons";
import { OrderLines } from "@/ui/OrderLines";
import { Way } from "@/ui/Way";
import { AccountOffer } from "./order/AccountOffer";
import { OrderActions } from "./order/OrderActions";
import { useOrder } from "./order/useOrder";

/** One order: where it is now, what is inside and what can be done with it. */
export default function OrderPage() {
  const { id = "", key } = useParams();
  const { t } = useLang();
  const { order, error, awaited, put, load } = useOrder(id, key);
  useHead({ title: order ? `${t.order.title} ${order.number}` : t.order.title, hidden: true });

  if (error)
    return (
      <section className="page">
        <h1 className="h1">{error === "missing" ? t.order.missing : t.order.title}</h1>
        <p className="lead">{error === "missing" ? t.order.missingText : t.errors.noNet}</p>
        <div className="row-gap">
          {error === "missing" ? (
            <L className="pill dark" to="/account">
              {t.nav.orders}
            </L>
          ) : (
            <button className="pill dark" type="button" onClick={() => void load()}>
              {t.errors.retry}
            </button>
          )}
        </div>
      </section>
    );
  return order ? <Shown order={order} put={put} awaited={awaited} /> : <div className="blank" />;
}

function Shown({ order, put, awaited }: { order: Order; put: (o: Order) => void; awaited: boolean }) {
  const { t, lang, to } = useLang();
  const go = useNavigate();
  const user = useUser();
  const { state } = useLocation() as { state: { exists?: boolean } | null };
  const { bg, ink } = STATUS_PAINT[order.status];
  const { customer: c, payment } = order;
  const paid = payment.status === "completed";
  const justPaid = paid && order.status === "new";
  const at = PATH.indexOf(order.status);
  const phone = formatPhone(c.phone);
  const when = (status: string) => order.history.filter((h) => h.status === status).pop()?.at;

  return (
    <div className="order">
      <section className="order-top" style={{ background: bg, color: ink } as CSSProperties}>
        {user && (
          <L className="go back" to="/account">
            <Back /> {t.nav.orders}
          </L>
        )}
        <h1 className="h1">
          {t.order.title} <span className="nw">{order.number}</span> {justPaid ? t.order.headlinePaid : t.order.headline[order.status]}
        </h1>
        {at >= 0 && (
          <Way
            at={at}
            stops={PATH.map((s) => t.order.status[s])}
            notes={PATH.map((s, i) => {
              const time = when(s) ?? (i === 0 ? order.createdAt : "");
              return i <= at && time ? dateText(time, lang) : "";
            })}
          />
        )}
        <div className="order-next">
          <p className="lead">
            {justPaid ? t.order.nextPaid(phone) : t.order.next[order.status](phone)}
            {awaited && <span className="order-wait">{t.order.waiting}</span>}
          </p>
          <OrderActions order={order} put={put} light={ink === LIGHT} />
        </div>
      </section>
      <AccountOffer phone={c.phone} exists={Boolean(state?.exists)} />
      <div className="order-in">
        <section>
          <h2 className="h3">{t.order.inside}</h2>
          <OrderLines items={order.items} />
          <div className="order-total">
            <span>{t.order.total}</span>
            <b>{money(order.total, lang)}</b>
          </div>
          {isActive(order) && (
            <button
              className="pill line"
              type="button"
              onClick={() => {
                repeatOrder(order, t);
                void go(to("/basket"));
              }}
            >
              <Repeat /> {t.order.repeat}
            </button>
          )}
        </section>
        <section>
          <h2 className="h3">{t.order.to}</h2>
          <dl className="facts">
            <Fact name={t.box.name}>{c.name}</Fact>
            <Fact name={t.order.phone}>{phone}</Fact>
            <Fact name={t.order.address}>{c.address}</Fact>
            <Fact name={t.order.company}>{[c.company, c.inn && `${t.box.inn} ${c.inn}`].filter(Boolean).join(", ")}</Fact>
            <Fact name={t.order.comment}>{c.comment}</Fact>
            <Fact name={t.order.payment}>{paymentText(order, t)}</Fact>
          </dl>
        </section>
      </div>
    </div>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function paymentText({ payment }: Order, t: ReturnType<typeof useLang>["t"]) {
  const how = payment.provider === "invoice" ? t.order.byInvoice : PROVIDERS[payment.provider];
  if (payment.status === "refunded") return t.order.refunded;
  return `${how}, ${(payment.status === "completed" ? t.order.paid : t.order.notPaid).toLowerCase()}`;
}
