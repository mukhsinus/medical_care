import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "@/lib/api";
import { sayError } from "@/lib/errors";
import { dateText, formatPhone, money } from "@/lib/format";
import { STATUS_PAINT } from "@/lib/orders";
import { useLang } from "@/state/lang";
import { useUser } from "@/state/session";
import { Field, PhoneField } from "@/ui/Field";
import { Back } from "@/ui/icons";
import { useSend } from "@/ui/useSend";
import { Find, Pager } from "./parts";
import type { Client, Pages, WorkOrder } from "./types";
import { useFilters, useList, useTyped } from "./useList";

export function Clients() {
  const { id } = useParams();
  return id ? <One key={id} id={id} /> : <List />;
}

function List() {
  const { lang } = useLang();
  const f = useFilters();
  const { data, error } = useList<{ users: Client[]; pagination: Pages }>(`/api/admin/users?${new URLSearchParams({ q: f.get("q"), page: f.get("page") || "1", limit: "40" })}`);
  const [text, type] = useTyped(f.get("q"), (q) => f.set("q", q));
  return (
    <>
      <div className="adm-top">
        <h1 className="cab-h">Клиенты {data && !f.get("q") && data.pagination.total}</h1>
        <Find label="Имя, телефон, почта или организация" value={text} set={type} />
      </div>
      {error && <p className="note bad">{error}</p>}
      {data && !data.users.length && <p className="adm-none">Ничего не нашлось</p>}
      <ul className="adm-list" aria-busy={!data}>
        {data?.users.map((u) => (
          <li key={u._id}>
            <Link className="person" to={`/admin/clients/${u._id}`}>
              <b>{u.company || u.name}</b>
              <span>{u.company && u.name}</span>
              <span>{formatPhone(u.phone)}</span>
              <span>{u.role === "admin" ? "менеджер" : u.createdAt && `с ${dateText(u.createdAt, lang, false)}`}</span>
            </Link>
          </li>
        ))}
      </ul>
      {data && <Pager at={data.pagination} set={(p) => f.set("page", p)} />}
    </>
  );
}

interface Card {
  user: Client;
  list: WorkOrder[];
  summary: { totalOrders: number; totalSpent: number };
}
const addressOf = (u: Client) => u.addressText ?? [u.address?.city, u.address?.street, u.address?.house].filter(Boolean).join(", ");

function One({ id }: { id: string }) {
  const { t, lang } = useLang();
  const [card, setCard] = useState<Card | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let left = false;
    api<Card>(`/api/admin/users/${id}`)
      .then((c) => !left && setCard(c))
      .catch((e) => !left && setError(sayError(e, t)));
    return () => {
      left = true;
    };
  }, [id, t]);
  return (
    <>
      <div className="adm-top">
        <Link className="go back" to="/admin/clients">
          <Back /> Все клиенты
        </Link>
        {error && <p className="note bad">{error}</p>}
        {card && <h1 className="cab-h">{card.user.company || card.user.name}</h1>}
      </div>
      {card && (
        <div className="work-cols person-in">
          <section>
            <h2 className="h3">
              {card.summary.totalOrders ? `Заказов: ${card.summary.totalOrders}` : "Заказов пока нет"}
              {card.summary.totalSpent > 0 && `, оплачено на ${money(card.summary.totalSpent, lang)}`}
            </h2>
            <ul className="person-orders">
              {card.list.map((o) => (
                <li key={o.id}>
                  <Link to={`/admin/orders/${o.id}`} style={{ "--c": STATUS_PAINT[o.status].bg } as CSSProperties}>
                    <b>{o.number}</b>
                    <i />
                    <span>
                      {t.order.status[o.status]}, {dateText(o.createdAt, lang, false)}
                    </span>
                    <b>{money(o.total, lang)}</b>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <Details user={card.user} changed={(user) => setCard({ ...card, user })} />
        </div>
      )}
    </>
  );
}

function Details({ user: u, changed }: { user: Client; changed: (u: Client) => void }) {
  const go = useNavigate();
  const me = useUser();
  const { busy, error, send } = useSend();
  const [name, setName] = useState(u.name);
  const [phone, setPhone] = useState(formatPhone(u.phone));
  const [email, setEmail] = useState(u.email ?? "");
  const [address, setAddress] = useState(addressOf(u));
  const [role, setRole] = useState(u.role);
  const [done, setDone] = useState("");
  const [link, setLink] = useState("");
  const [asking, setAsking] = useState(false);
  const own = me?.id === u._id;
  return (
    <section>
      <h2 className="h3">Данные</h2>
      <form
        className="data-form"
        onSubmit={(e) => {
          e.preventDefault();
          setDone("");
          void send(async () => {
            const r = await api<{ user: Client }>(`/api/admin/users/${u._id}`, { method: "PUT", body: { name, phone, email, addressText: address, role } });
            changed(r.user);
            setDone("Сохранено");
          });
        }}
      >
        <Field label="Имя" value={name} set={setName} maxLength={120} required />
        <PhoneField value={phone} set={setPhone} />
        <Field label="Почта" type="email" value={email} set={setEmail} maxLength={200} />
        <Field area label="Адрес" value={address} set={setAddress} maxLength={400} />
        <label className="switch switch-text">
          <input type="checkbox" checked={role === "admin"} disabled={own} onChange={(e) => setRole(e.target.checked ? "admin" : "user")} />
          <i />
          Менеджер: видит заказы и меняет цены
        </label>
        <div className="row-gap">
          <button className="pill dark" type="submit" disabled={busy}>
            Сохранить
          </button>
          {done && <span role="status">{done}</span>}
        </div>
      </form>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
      <div className="person-more">
        <button className="text-btn" type="button" disabled={busy} onClick={() => send(async () => setLink((await api<{ url: string }>(`/api/admin/users/${u._id}/login-link`, { method: "POST", body: { locale: "ru" } })).url))}>
          Ссылка для входа без пароля
        </button>
        {!own &&
          (asking ? (
            <span className="work-sure">
              Удалить кабинет? Заказы останутся.
              <button
                className="text-btn"
                type="button"
                disabled={busy}
                onClick={() =>
                  send(async () => {
                    await api(`/api/admin/users/${u._id}`, { method: "DELETE" });
                    void go("/admin/clients", { replace: true });
                  })
                }
              >
                Да, удалить
              </button>
              <button className="text-btn" type="button" onClick={() => setAsking(false)}>
                Нет
              </button>
            </span>
          ) : (
            <button className="text-btn" type="button" onClick={() => setAsking(true)}>
              Удалить кабинет
            </button>
          ))}
      </div>
      {link && (
        <div className="note">
          Отправьте клиенту. Ссылка сработает один раз в течение суток:
          <input className="person-link" readOnly value={link} aria-label="Ссылка для входа" onFocus={(e) => e.currentTarget.select()} />
          <button className="text-btn" type="button" onClick={() => void navigator.clipboard?.writeText(link).then(() => setDone("Ссылка скопирована"))}>
            Скопировать
          </button>
        </div>
      )}
    </section>
  );
}
