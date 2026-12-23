import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { sayError } from "@/lib/errors";
import { useLang } from "@/state/lang";
import { loadShop } from "@/state/shop";
import { Field } from "@/ui/Field";
import { useSend } from "@/ui/useSend";
import type { Company } from "./types";

export function Settings() {
  return (
    <>
      <div className="adm-top">
        <h1 className="cab-h">Настройки</h1>
      </div>
      <div className="data">
        <Requisites />
        <Chats />
      </div>
    </>
  );
}

const FIELDS: [keyof Company, string, string][] = [
  ["name", "Название", "ООО «…»"],
  ["inn", "ИНН", ""],
  ["address", "Юридический адрес", ""],
  ["bank", "Банк", ""],
  ["account", "Расчётный счёт", ""],
  ["mfo", "МФО", ""],
  ["director", "Директор", ""],
  ["phone", "Телефон в счёте", ""],
];

/** With these details the PDF of an order becomes an invoice. */
function Requisites() {
  const { t } = useLang();
  const { busy, error, setError, send } = useSend();
  const [company, setCompany] = useState<Company | null>(null);
  const [complete, setComplete] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    api<{ company: Company; complete: boolean }>("/api/admin/company")
      .then((r) => {
        setCompany(r.company);
        setComplete(r.complete);
      })
      .catch((e) => setError(sayError(e, t)));
  }, [setError, t]);
  const field = ([key, label, placeholder]: (typeof FIELDS)[number]) =>
    company && (
      <Field
        key={key}
        label={label}
        placeholder={placeholder}
        value={company[key]}
        maxLength={300}
        set={(value) => {
          setSaved(false);
          setCompany({ ...company, [key]: value });
        }}
      />
    );
  return (
    <section>
      <h2 className="cab-h">Реквизиты для счёта</h2>
      <p className="lead adm-lead">
        {complete ? "Реквизиты заполнены: клиенты скачивают счёт на оплату." : "Пока нет названия, ИНН, банка, счёта и МФО, вместо счёта клиент скачивает «Заявку» без реквизитов."}{" "}
        Название, ИНН и юридический адрес видны всем внизу сайта, банковские данные только в счёте.
      </p>
      {company && (
        <form
          className="data-form"
          onSubmit={(e) => {
            e.preventDefault();
            void send(async () => {
              const r = await api<{ company: Company; complete: boolean }>("/api/admin/company", { method: "PUT", body: company });
              setCompany(r.company);
              setComplete(r.complete);
              setSaved(true);
              void loadShop(true);
            });
          }}
        >
          {FIELDS.map(field)}
          <label className="switch switch-text">
            <input
              type="checkbox"
              checked={company.vat === "yes"}
              onChange={(e) => {
                setSaved(false);
                setCompany({ ...company, vat: e.target.checked ? "yes" : "" });
              }}
            />
            <i />
            Плательщик НДС: выделять НДС 12% в счёте
          </label>
          {field(["office", "Адрес офиса для клиентов, виден в контактах", "улица, дом, ориентир"])}
          <button className="pill dark" type="submit" disabled={busy}>
            {saved ? "Сохранено" : "Сохранить"}
          </button>
        </form>
      )}
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

interface Telegram {
  bot: string | null;
  chats: { chatId: string; title: string; type: string }[];
}
/** Where the news about orders goes. */
function Chats() {
  const { t } = useLang();
  const { busy, error, setError, send } = useSend();
  const [data, setData] = useState<Telegram | null>(null);
  useEffect(() => {
    api<Telegram>("/api/admin/telegram")
      .then(setData)
      .catch((e) => setError(sayError(e, t)));
  }, [setError, t]);
  return (
    <section>
      <h2 className="cab-h">Telegram</h2>
      {data && (
        <>
          <p className="lead adm-lead">
            {data.bot ? (
              <>
                Новые заказы бот{" "}
                <a className="u" href={`https://t.me/${data.bot}`} target="_blank" rel="noreferrer">
                  @{data.bot}
                </a>{" "}
                присылает в эти чаты:
              </>
            ) : (
              "Бот не отвечает: проверьте TELEGRAM_BOT_TOKEN на сервере. Без бота менеджеры не получают новые заказы в Telegram, а клиенты не могут войти по коду."
            )}
          </p>
          <ul className="chats">
            {data.chats.map((c) => (
              <li key={c.chatId}>
                <b>{c.title || c.chatId}</b>
                <button
                  className="text-btn"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    send(async () => {
                      await api(`/api/admin/telegram/${encodeURIComponent(c.chatId)}`, { method: "DELETE" });
                      setData({ ...data, chats: data.chats.filter((x) => x !== c) });
                    })
                  }
                >
                  Отключить
                </button>
              </li>
            ))}
            {!data.chats.length && <li>Пока ни одного чата.</li>}
          </ul>
          <p>Чтобы подключить чат, добавьте бота в группу менеджеров и отправьте там команду /setgroup.</p>
        </>
      )}
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
