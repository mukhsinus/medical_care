import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Link, useParams } from "react-router";
import { api } from "@/lib/api";
import { sayError } from "@/lib/errors";
import { dateText, fmt, formatPhone, money } from "@/lib/format";
import { invoiceUrl, itemName, orderPath, PROVIDERS, STATUS_PAINT } from "@/lib/orders";
import type { Status } from "@/lib/orders";
import { paint, variants } from "@/lib/catalog";
import { useLang } from "@/state/lang";
import { Field } from "@/ui/Field";
import { Back, Down, File } from "@/ui/icons";
import { useSend } from "@/ui/useSend";
import { Find, Pager } from "./parts";
import type { OrderPage, WorkOrder } from "./types";
import { useFilters, useList, useTyped } from "./useList";

const TABS: [Status | "", string][] = [
  ["", "Все"],
  ["new", "Новые"],
  ["confirmed", "Подтверждены"],
  ["shipped", "В пути"],
  ["delivered", "Доставлены"],
  ["cancelled", "Отменены"],
  ["unfinished", "Не оплачены на старом сайте"],
];
const NAME: Record<Status, string> = { new: "Новый", confirmed: "Подтверждён", shipped: "В пути", delivered: "Доставлен", cancelled: "Отменён", unfinished: "Не оформлен" };
const NEXT: Partial<Record<Status, [Status, string]>> = {
  new: ["confirmed", "Подтвердить"],
  confirmed: ["shipped", "Отдать в доставку"],
  shipped: ["delivered", "Доставлен"],
  unfinished: ["new", "Взять в работу"],
};

export function Orders() {
  const { id } = useParams();
  return id ? <One key={id} id={id} /> : <List />;
}

function List() {
  const f = useFilters();
  const status = f.get("status");
  const opened = useRef(new Set<string>());
  // an order that is open stays where it is, even when its new status belongs to another tab
  const keep = useCallback((old: OrderPage, fresh: OrderPage) => {
    const orders = [...fresh.orders];
    old.orders.forEach((o, i) => {
      if (opened.current.has(o.id) && !orders.some((x) => x.id === o.id)) orders.splice(i, 0, o);
    });
    return { ...fresh, orders };
  }, []);
  const { data, error, setData } = useList(`/api/admin/orders?${new URLSearchParams({ status, q: f.get("q"), page: f.get("page") || "1" })}`, keep);
  const [text, type] = useTyped(f.get("q"), (q) => f.set("q", q));
  const all = data ? Object.values(data.counts).reduce((a, n) => a + n, 0) : 0;
  const changed = (o: WorkOrder) =>
    setData((d) => {
      const was = d?.orders.find((x) => x.id === o.id);
      if (!d || !was) return d;
      const counts = { ...d.counts };
      counts[was.status]--;
      counts[o.status]++;
      return { ...d, counts, orders: d.orders.map((x) => (x.id === o.id ? o : x)) };
    });
  return (
    <>
      <div className="adm-top">
        <h1 className="cab-h">Заказы</h1>
        <Find label="Номер, телефон, имя или организация" value={text} set={type} />
        <div className="adm-tabs" role="group" aria-label="Статус">
          {TABS.map(([key, name]) => {
            const n = key ? data?.counts[key] : all;
            if (key === "unfinished" && !n && status !== key) return null;
            return (
              <button key={key} className="chip" type="button" aria-pressed={status === key} onClick={() => f.set("status", key)}>
                {key && <i style={{ background: STATUS_PAINT[key].bg }} />}
                {name} {n !== undefined && data && <b>{n}</b>}
              </button>
            );
          })}
        </div>
      </div>
      {error && <p className="note bad">{error}</p>}
      {data && !data.orders.length && <p className="adm-none">{f.get("q") ? "Ничего не нашлось" : "Здесь пока пусто"}</p>}
      <ul className="adm-list" aria-busy={!data}>
        {data?.orders.map((o) => (
          <Row
            key={o.id}
            order={o}
            changed={changed}
            toggled={(open) => {
              if (open) opened.current.add(o.id);
              else opened.current.delete(o.id);
            }}
          />
        ))}
      </ul>
      {data && <Pager at={data.pagination} set={(p) => f.set("page", p)} />}
    </>
  );
}

const paidText = (o: WorkOrder) => {
  const how = o.payment.provider === "invoice" ? "по счёту" : PROVIDERS[o.payment.provider];
  if (o.payment.status === "completed") return `Оплачен, ${how}`;
  if (o.payment.status === "refunded") return `Деньги возвращены, ${how}`;
  return `Не оплачен, ${how}`;
};

function Row({ order: o, changed, toggled }: { order: WorkOrder; changed: (o: WorkOrder) => void; toggled: (open: boolean) => void }) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const { bg, ink } = STATUS_PAINT[o.status];
  return (
    <li className="work" data-open={open} style={{ "--c": bg, "--i": ink } as CSSProperties}>
      <button
        className="work-row"
        type="button"
        aria-expanded={open}
        onClick={() => {
          toggled(!open);
          setOpen(!open);
        }}
      >
        <b className="work-n">{o.number}</b>
        <span className="work-who">
          <b>{o.customer.company || o.customer.name}</b>
          <span>
            {o.customer.company && `${o.customer.name}, `}
            {formatPhone(o.customer.phone)}
          </span>
        </span>
        <span className="work-sum">
          <b>{money(o.total, lang)}</b>
          <span>
            {t.lines(o.items.length)}. {paidText(o)}
          </span>
        </span>
        <span className="work-when">
          <b>{NAME[o.status]}</b>
          <span>{dateText(o.createdAt, lang)}</span>
        </span>
        <Down width={22} height={14} />
      </button>
      {open && <Work order={o} changed={changed} />}
    </li>
  );
}

/** One order by its own address: links from Telegram lead here. */
function One({ id }: { id: string }) {
  const { t, lang } = useLang();
  const [order, setOrder] = useState<WorkOrder | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let left = false;
    api<{ order: WorkOrder }>(`/api/admin/orders/${id}`)
      .then((r) => !left && setOrder(r.order))
      .catch((e) => !left && setError(sayError(e, t)));
    return () => {
      left = true;
    };
  }, [id, t]);
  const { bg, ink } = STATUS_PAINT[order?.status ?? "cancelled"];
  return (
    <div className="work work-one" data-open="true" style={{ "--c": bg, "--i": ink } as CSSProperties}>
      <div className="work-one-top">
        <Link className="go back" to="/admin/orders">
          <Back /> Все заказы
        </Link>
        {error && <p className="note bad">{error}</p>}
        {order && (
          <>
            <h1 className="cab-h">Заказ {order.number}</h1>
            <p>
              <b>{NAME[order.status]}.</b> {money(order.total, lang)}. {paidText(order)}. {dateText(order.createdAt, lang)}
            </p>
          </>
        )}
      </div>
      {order && <Work order={order} changed={setOrder} />}
    </div>
  );
}

const EVENT: Record<WorkOrder["history"][number]["status"], string> = { ...NAME, new: "Принят", paid: "Оплачен", unpaid: "Отметка об оплате снята", refunded: "Деньги возвращены" };
const WHO = { client: "клиент", manager: "менеджер", payment: "платёжная система", system: "сайт" };

/** Everything that can be done with an order. */
function Work({ order: o, changed }: { order: WorkOrder; changed: (o: WorkOrder) => void }) {
  const { t, lang } = useLang();
  const { busy, error, send } = useSend();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState(o.managerNote);
  const patch = (body: { status?: Status; paid?: boolean; managerNote?: string }) =>
    send(async () => {
      changed((await api<{ order: WorkOrder }>(`/api/admin/orders/${o.id}`, { method: "PATCH", body })).order);
      setAsking(false);
    });
  const next = NEXT[o.status];
  const paid = o.payment.status === "completed";
  const c = o.customer;
  const who: [string, React.ReactNode][] = [
    ["Имя", c.name],
    [
      "Телефон",
      <span key="phone" className="work-tel">
        <a className="u" href={`tel:${c.phone}`}>
          {formatPhone(c.phone)}
        </a>
        <a className="u" href={`https://t.me/${c.phone}`} target="_blank" rel="noreferrer">
          Telegram
        </a>
      </span>,
    ],
    ["Адрес", c.address],
    ["Организация", [c.company, c.inn && `ИНН ${c.inn}`].filter(Boolean).join(", ")],
    ["Комментарий", c.comment],
    ["Транзакция", o.transactionId],
  ];
  return (
    <div className="work-in">
      <div className="work-acts">
        {next && (
          <button className="pill dark" type="button" disabled={busy} onClick={() => patch({ status: next[0] })}>
            {next[1]}
          </button>
        )}
        {o.payment.provider === "invoice" && o.status !== "cancelled" && (
          <button className="pill line" type="button" disabled={busy} onClick={() => patch({ paid: !paid })}>
            {paid ? "Снять отметку об оплате" : "Деньги пришли"}
          </button>
        )}
        {o.key && (
          <a className="pill line" href={invoiceUrl(o, "ru")} target="_blank" rel="noreferrer">
            <File /> PDF
          </a>
        )}
        <label className="pull">
          <span>Другой статус</span>
          <Down />
          <select value="" disabled={busy} onChange={(e) => patch({ status: e.target.value as Status })}>
            <option value="" disabled>
              Другой статус
            </option>
            {(["new", "confirmed", "shipped", "delivered"] as const)
              .filter((s) => s !== o.status)
              .map((s) => (
                <option key={s} value={s}>
                  {NAME[s]}
                </option>
              ))}
          </select>
        </label>
        {o.status !== "cancelled" &&
          (asking ? (
            <span className="work-sure">
              Точно отменить?
              <button className="text-btn" type="button" disabled={busy} onClick={() => patch({ status: "cancelled" })}>
                Да, отменить
              </button>
              <button className="text-btn" type="button" onClick={() => setAsking(false)}>
                Нет
              </button>
            </span>
          ) : (
            <button className="text-btn" type="button" onClick={() => setAsking(true)}>
              Отменить заказ
            </button>
          ))}
      </div>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
      <div className="work-cols">
        <ul className="work-items">
          {o.items.map((i, n) => {
            const v = i.id ? variants.get(i.id) : undefined;
            return (
              <li key={n}>
                <i style={{ background: v ? paint(v).bg : "#dfe3e9" }} />
                <span>
                  {itemName(i, lang)}
                  <small>
                    {money(i.price, lang)}
                    {i.toOrder && ", под заказ"}
                    {i.deducted > 0 && `, со склада списано ${i.deducted}`}
                  </small>
                </span>
                <b>{t.count(i.quantity, i.unit)}</b>
                <b>{fmt(i.price * i.quantity)}</b>
              </li>
            );
          })}
        </ul>
        <div>
          <dl className="work-dl">
            {who
              .filter(([, value]) => value)
              .map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
          <div className="work-links">
            {o.key && (
              <a className="u" href={`/${o.locale}${orderPath(o)}`} target="_blank" rel="noreferrer">
                Как видит клиент
              </a>
            )}
            {o.userId && (
              <Link className="u" to={`/admin/clients/${o.userId}`}>
                Все заказы клиента
              </Link>
            )}
          </div>
          <Field area label="Заметка для своих, клиент её не видит" value={note} set={setNote} maxLength={2000} onBlur={() => note.trim() !== o.managerNote && patch({ managerNote: note })} />
          <ol className="work-log">
            {o.history.map((h, i) => (
              <li key={i}>
                {dateText(h.at, lang)} <b>{EVENT[h.status]}</b> <span>{[h.by && WHO[h.by], h.note].filter(Boolean).join(", ")}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
