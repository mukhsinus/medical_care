import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { getOrder, PATH, STATUS_PAINT } from "@/lib/orders";
import type { Order } from "@/lib/orders";
import { useLang } from "@/state/lang";
import { forgetOrder, useKnownOrders } from "@/state/session";
import { LoginFlow } from "@/ui/LoginFlow";
import { Way } from "@/ui/Way";
import { OrderCard } from "./OrderCard";

/** For somebody who has not logged in: the way in, and the orders made from this device. */
export function Entry() {
  const orders = useDeviceOrders();
  const { t } = useLang();
  return (
    <div className="entry">
      <div className="entry-form">
        <LoginFlow />
      </div>
      {orders.length ? (
        <section className="entry-orders">
          <h2 className="h3">{t.account.here}</h2>
          <p>{t.account.hereText}</p>
          {orders.map((o) => (
            <OrderCard key={o.id} order={o} />
          ))}
        </section>
      ) : (
        <Peek />
      )}
    </div>
  );
}

/** What waits inside, shown with the same parts the account is made of. */
function Peek() {
  const { t } = useLang();
  const { bg, ink } = STATUS_PAINT.shipped;
  return (
    <div className="peek" style={{ background: bg, color: ink }} aria-hidden="true">
      <p className="peek-h">
        {t.order.title} 1024 {t.account.peek}
      </p>
      <Way at={2} stops={PATH.map((s) => t.order.status[s])} />
    </div>
  );
}

function useDeviceOrders() {
  const known = useKnownOrders();
  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => {
    let left = false;
    void Promise.all(
      known.slice(0, 10).map((o) =>
        getOrder(o.id, o.key).catch((e) => {
          if (e instanceof ApiError && e.code === "NO_ORDER") forgetOrder(o.id);
          return null;
        }),
      ),
    ).then((list) => !left && setOrders(list.filter((o) => o !== null)));
    return () => {
      left = true;
    };
  }, [known]);
  return orders;
}
