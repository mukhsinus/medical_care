import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useNavigate } from "react-router";
import { api } from "@/lib/api";
import { paint, photosOf, photoUrl, variantName, variants } from "@/lib/catalog";
import { dateText, fmt, money } from "@/lib/format";
import { isActive, itemName, orderPath, repeatOrder, STATUS_PAINT } from "@/lib/orders";
import type { Order } from "@/lib/orders";
import { box, useQty } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { useClaimed } from "@/state/session";
import { availability, priceOf, useShop } from "@/state/shop";
import { Repeat } from "@/ui/icons";
import { openQuick } from "@/ui/quick";
import { OrderCard } from "./OrderCard";

const PAGE = 10;

export function Orders() {
  const { t } = useLang();
  const { orders, failed, load } = useOrders();
  if (!orders)
    return failed ? (
      <div className="cab-none">
        <p className="lead">{t.account.failed}</p>
        <button className="pill dark" type="button" onClick={() => void load()}>
          {t.errors.retry}
        </button>
      </div>
    ) : (
      <div className="blank" />
    );
  if (!orders.length) return <Nothing />;
  const active = orders.filter(isActive);
  const past = orders.filter((o) => !isActive(o));
  return (
    <>
      <RepeatLast order={orders.find((o) => o.status !== "cancelled") ?? orders[0]} />
      {active.map((o) => (
        <OrderCard key={o.id} order={o} />
      ))}
      <Usual orders={orders} />
      {past.length > 0 && <Past orders={past} />}
    </>
  );
}

function useOrders() {
  const claimed = useClaimed();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setOrders((await api<{ orders: Order[] }>("/api/user/orders")).orders);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, claimed]);
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);
  return { orders, failed, load };
}

function Nothing() {
  const { t } = useLang();
  return (
    <div className="cab-none">
      <h2 className="h2">{t.account.none}</h2>
      <p className="lead">{t.account.noneText}</p>
      <div className="row-gap">
        <button className="pill dark" type="button" onClick={() => openQuick()}>
          {t.nav.quick}
        </button>
        <L className="pill line" to="/catalog">
          {t.nav.catalog}
        </L>
      </div>
    </div>
  );
}

function useRepeat() {
  const { t, to } = useLang();
  const go = useNavigate();
  return (o: Order) => {
    repeatOrder(o, t);
    void go(to("/basket"));
  };
}

const contents = (o: Order, lang: "ru" | "uz" | "en", most: number) => o.items.slice(0, most).map((i) => `${itemName(i, lang)} × ${fmt(i.quantity)}`);

/** Most clinics order the same things every time, so this is the first button. */
function RepeatLast({ order }: { order: Order }) {
  const { t, lang } = useLang();
  const repeat = useRepeat();
  return (
    <div className="again">
      <button className="pill dark big" type="button" onClick={() => repeat(order)}>
        <Repeat /> {t.account.repeatLast}
      </button>
      <p>
        {t.lines(order.items.length)}, {money(order.total, lang)}, {dateText(order.createdAt, lang, false)}
      </p>
    </div>
  );
}

/* ---------- what is ordered again and again ---------- */

function usualGoods(orders: Order[]) {
  const goods = new Map<string, { id: string; times: number; quantity: number }>();
  for (const o of orders)
    if (o.status !== "cancelled")
      for (const i of o.items) {
        if (!i.id || !variants.has(i.id)) continue;
        const known = goods.get(i.id);
        if (known) known.times++;
        else goods.set(i.id, { id: i.id, times: 1, quantity: i.quantity }); // the newest order is the first
      }
  return [...goods.values()].sort((a, b) => b.times - a.times).slice(0, 8);
}

function Usual({ orders }: { orders: Order[] }) {
  const { t } = useLang();
  const goods = useMemo(() => usualGoods(orders), [orders]);
  if (orders.length < 2 || goods.length < 2) return null;
  return (
    <section className="usual">
      <h2 className="cab-h">{t.account.often}</h2>
      <ul>
        {goods.map((g) => (
          <UsualRow key={g.id} {...g} />
        ))}
      </ul>
    </section>
  );
}

function UsualRow({ id, quantity }: { id: string; quantity: number }) {
  const { t, lang } = useLang();
  const shop = useShop();
  const have = useQty(id);
  const v = variants.get(id)!;
  const { bg, ink } = paint(v);
  const name = variantName(v, lang);
  const photo = photosOf(v)[0];
  const off = availability(v, shop) === "off";
  return (
    <li className="usual-row" style={{ background: bg, color: ink, "--i": ink, "--c": bg } as CSSProperties}>
      <span className="usual-photo" aria-hidden="true">
        {photo && <img src={photoUrl(photo)} width={photo[1]} height={photo[2]} alt="" loading="lazy" />}
      </span>
      <L to={`/catalog/${v.product.id}?v=${encodeURIComponent(id)}`} className="usual-name">
        <span>{name}</span>
        <small>
          {off ? t.goods_.off : t.wall.forSum(t.count(quantity, v.product.unit), money(priceOf(v, shop) * quantity, lang))}
          {have > 0 && t.wall.have(fmt(have))}
        </small>
      </L>
      <button className="usual-add" type="button" disabled={off} aria-label={t.wall.add(`${name}, ${t.count(quantity, v.product.unit)}`)} onClick={() => box.add(id, quantity)}>
        +{fmt(quantity)}
      </button>
    </li>
  );
}

/* ---------- orders that are over ---------- */

function Past({ orders }: { orders: Order[] }) {
  const { t } = useLang();
  const [shown, setShown] = useState(PAGE);
  return (
    <section className="past">
      <h2 className="cab-h">{t.account.before}</h2>
      <ul>
        {orders.slice(0, shown).map((o) => (
          <PastRow key={o.id} order={o} />
        ))}
      </ul>
      {orders.length > shown && (
        <button className="pill line" type="button" onClick={() => setShown(shown + PAGE)}>
          {t.account.more}
        </button>
      )}
    </section>
  );
}

function PastRow({ order: o }: { order: Order }) {
  const { t, lang } = useLang();
  const repeat = useRepeat();
  const { bg, ink } = STATUS_PAINT[o.status];
  const inside = contents(o, lang, 3).join(", ") + (o.items.length > 3 ? t.account.and(o.items.length - 3) : "");
  return (
    <li className="past-row" style={{ "--c": bg, "--i": ink } as CSSProperties}>
      <L className="past-go" to={orderPath(o)}>
        <b>
          {t.order.title} <span className="nw">{o.number}</span>
        </b>
        <span className="past-when">
          <i aria-hidden="true" />
          {t.order.status[o.status]}, {dateText(o.createdAt, lang, false)}
        </span>
        <span className="past-in">{inside}</span>
        <span className="past-sum">{money(o.total, lang)}</span>
      </L>
      <button className="pill line small" type="button" onClick={() => repeat(o)}>
        <Repeat width={20} height={20} /> {t.account.again}
      </button>
    </li>
  );
}
