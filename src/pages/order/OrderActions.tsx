import { useState } from "react";
import { useNavigate } from "react-router";
import { api, ApiError } from "@/lib/api";
import { invoiceUrl, isActive, PROVIDERS, repeatOrder } from "@/lib/orders";
import type { Order } from "@/lib/orders";
import { useLang } from "@/state/lang";
import { useUser } from "@/state/session";
import { useShop } from "@/state/shop";
import type { Provider } from "@/state/shop";
import { File, Repeat } from "@/ui/icons";
import { useSend } from "@/ui/useSend";

/** Everything that can be done with an order, the most useful thing first. */
export function OrderActions({ order, put, light }: { order: Order; put: (o: Order) => void; light: boolean }) {
  const { t, lang, to } = useLang();
  const go = useNavigate();
  const shop = useShop();
  const user = useUser();
  const [asking, setAsking] = useState<"" | "pay" | "cancel">("");
  const { busy, error, setError, send } = useSend();
  const active = isActive(order);
  const payable = order.payment.canPay && order.payment.online ? shop.payments : [];
  const main = light ? "pill white" : "pill dark";

  const refused = (text: string) => (e: unknown) => {
    if (e instanceof ApiError && e.status === 409) return setError(text);
    throw e;
  };
  const pay = (provider: Provider) =>
    send(() =>
      api<{ redirectUrl: string }>(`/api/orders/${order.id}/pay`, { method: "POST", body: { provider, k: order.key }, guestOk: true })
        .then((r) => window.location.assign(r.redirectUrl))
        .catch(refused(t.order.cannotPay)),
    );
  const cancel = () =>
    send(() =>
      api<{ order: Order }>(`/api/orders/${order.id}/cancel`, { method: "POST", body: { k: order.key }, guestOk: true })
        .then((r) => {
          put(r.order);
          setAsking("");
        })
        .catch(refused(t.order.cannotCancel)),
    );
  const repeat = () => {
    repeatOrder(order, t);
    void go(to("/basket"));
  };

  return (
    <div className="order-acts">
      <div className="row-gap">
        {!active && (
          <button className={main} type="button" onClick={repeat}>
            <Repeat /> {t.order.repeat}
          </button>
        )}
        {payable.length > 0 &&
          (asking === "pay" ? (
            <span className="order-ask" role="group" aria-label={t.order.payHow}>
              {payable.map((p) => (
                <button key={p} className={main} type="button" aria-busy={busy} onClick={() => pay(p)}>
                  {PROVIDERS[p]}
                </button>
              ))}
            </span>
          ) : (
            <button className={main} type="button" aria-busy={busy} onClick={() => (payable.length > 1 ? setAsking("pay") : void pay(payable[0]))}>
              {t.order.payNow}
            </button>
          ))}
        <a className="pill line" href={invoiceUrl(order, lang)} target="_blank" rel="noreferrer">
          <File /> {shop.invoice ? t.order.invoice : t.order.request}
        </a>
        {active && shop.bot && !user?.telegram && (
          <a className="pill line" href={`https://t.me/${shop.bot}?start=o_${order.id}_${order.key}`} target="_blank" rel="noreferrer">
            {t.order.news}
          </a>
        )}
        {order.payment.receipt && (
          <a className="pill line" href={order.payment.receipt} target="_blank" rel="noreferrer">
            {t.order.receipt}
          </a>
        )}
      </div>
      {order.canCancel && (
        <div className="order-cancel">
          {asking === "cancel" ? (
            <>
              <b>{t.order.cancelSure}</b>
              <button className="text-btn" type="button" aria-busy={busy} onClick={cancel}>
                {t.order.cancelYes}
              </button>
              <button className="text-btn" type="button" onClick={() => setAsking("")}>
                {t.order.cancelNo}
              </button>
            </>
          ) : (
            <button className="text-btn" type="button" onClick={() => setAsking("cancel")}>
              {t.order.cancel}
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
