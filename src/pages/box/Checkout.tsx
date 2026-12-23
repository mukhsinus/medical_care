import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router";
import { api, ApiError } from "@/lib/api";
import { variantId, variantName, variants } from "@/lib/catalog";
import { formatPhone, money, phoneReady } from "@/lib/format";
import type { Order } from "@/lib/orders";
import { box, orderIsMade, requestId, totals, useLines, useTotals } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { rememberOrder, savedContact, saveContact, signIn, useUser } from "@/state/session";
import type { Contact, Session } from "@/state/session";
import { applyQuote, loadShop, priceById, useShop } from "@/state/shop";
import type { Provider } from "@/state/shop";
import { Field, PhoneField } from "@/ui/Field";
import { LoginFlow } from "@/ui/LoginFlow";
import { Window } from "@/ui/Window";

const PROVIDERS: Record<Provider, string> = { payme: "Payme", click: "Click", uzum: "Uzum" };
type Payment = Provider | "invoice";
type Mistakes = Partial<Record<"name" | "phone" | "address" | "inn", string>>;
interface Answer {
  order: Order;
  redirectUrl: string | null;
  account: "own" | "created" | "exists" | "guest";
  session: Session | null;
}
interface Note {
  text: string;
  /** The server is out of reach, so another way to send the order is offered. */
  broken?: boolean;
}

const startContact = (): Contact => {
  const c = savedContact();
  return { ...c, phone: formatPhone(c.phone) };
};

export function Checkout() {
  const { t, lang, to } = useLang();
  const go = useNavigate();
  const shop = useShop();
  const user = useUser();
  const lines = useLines();
  const { sum, left, ok } = useTotals();
  const form = useRef<HTMLFormElement>(null);
  const [who, setWho] = useState(startContact);
  const [comment, setComment] = useState("");
  const [asCompany, setAsCompany] = useState(Boolean(who.company || who.inn));
  const [withComment, setWithComment] = useState(false);
  const [chosen, setPayment] = useState<Payment>("invoice");
  const [mistakes, setMistakes] = useState<Mistakes>({});
  const [note, setNote] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(false);

  const noCode = Object.keys(lines).map((id) => variants.get(id)!).find((v) => !v.fiscal);
  const payment: Payment = chosen !== "invoice" && !noCode && shop.payments.includes(chosen) ? chosen : "invoice";

  const change = (patch: Partial<Contact>) => {
    const next = { ...who, ...patch };
    setWho(next);
    saveContact(next);
    setMistakes((m) => ({ ...m, ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])) }));
  };
  const show = (found: Mistakes) => {
    setMistakes(found);
    const first = (["name", "phone", "address", "inn"] as const).find((k) => found[k]);
    if (first) form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    return Boolean(first);
  };
  const check = (): Mistakes => {
    const inn = asCompany ? who.inn.replace(/\D/g, "") : "";
    return {
      name: who.name.trim().length < 2 ? t.errors.needName : undefined,
      phone: phoneReady(who.phone) ? undefined : t.errors.badPhone,
      address: who.address.trim().length < 3 ? t.errors.needAddress : undefined,
      inn: inn && inn.length !== 9 && inn.length !== 14 ? t.errors.badInn : undefined,
    };
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!ok) return document.getElementById("fill")?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (show(check())) return;
    setBusy(true);
    setNote(null);
    const order = {
      items: Object.entries(lines).map(([id, quantity]) => {
        const v = variants.get(id)!;
        return { productId: v.product.id, size: v.size?.key, color: v.colour, quantity };
      }),
      contact: { ...who, ...(asCompany ? {} : { company: "", inn: "" }), comment: withComment ? comment : "" },
      payment,
      locale: lang,
      total: sum,
    };
    try {
      const done = await api<Answer>("/api/orders", { method: "POST", body: { ...order, requestId: requestId(order) }, guestOk: true });
      orderIsMade();
      if (done.session) signIn(done.session);
      else if (done.account !== "own") rememberOrder(done.order);
      const path = to(`/order/${done.order.id}/${done.order.key}`);
      await go(path, { replace: true });
      box.clear();
      // the order page stays behind, so "back" from the bank leads to the order
      if (done.redirectUrl) window.location.assign(done.redirectUrl);
    } catch (error) {
      explain(error);
      setBusy(false);
    }
  }

  function explain(error: unknown) {
    const { code, data } = error instanceof ApiError ? error : new ApiError("SERVER", "");
    const drop = (ids: string[], text: string) => {
      const names = ids.flatMap((id) => (variants.has(id) ? [variantName(variants.get(id)!, lang)] : []));
      ids.forEach((id) => box.set(id, 0));
      setNote({ text: `${text} ${names.join("; ")}` });
      void loadShop(true);
    };
    switch (code) {
      case "PRICE_CHANGED": {
        applyQuote((data.quote as { items: { id: string; price: number }[] }).items);
        return setNote({ text: t.errors.prices(money(sum, lang), money(totals(box.get()).sum, lang)) });
      }
      case "NOT_FOR_SALE":
        return drop(data.items as string[], t.errors.off);
      case "UNKNOWN_ITEM":
        return drop(
          (data.items as { productId: number; size?: string; color?: string }[]).map((i) => variantId({ id: i.productId }, i.size, i.color)),
          t.errors.unknown,
        );
      case "MIN_ORDER":
        void loadShop(true);
        return setNote({ text: t.box.short(money(Number(data.min) - Number(data.total), lang)) });
      case "NO_FISCAL_CODE":
      case "PAYMENT_OFF":
        setPayment("invoice");
        void loadShop(true);
        return setNote({ text: code === "PAYMENT_OFF" ? t.errors.payOff : t.errors.fiscal });
      case "NEED_NAME":
        return void show({ name: t.errors.needName });
      case "BAD_PHONE":
        return void show({ phone: t.errors.badPhone });
      case "NEED_ADDRESS":
        return void show({ address: t.errors.needAddress });
      case "TOO_MANY":
        return setNote({ text: t.errors.many });
      default:
        setNote({ text: code === "OFFLINE" ? t.errors.offline : t.errors.server, broken: true });
    }
  }

  return (
    <form className="checkout" id="checkout" ref={form} noValidate onSubmit={submit}>
      <div>
        <h2 className="checkout-h">{t.box.who}</h2>
        {user ? (
          <p className="checkout-lead">{t.box.hello(user.name)}</p>
        ) : (
          <p className="checkout-lead">
            {t.box.whoText}{" "}
            <button className="u" type="button" onClick={() => setLogin(true)}>
              {t.box.haveAccount}
            </button>
          </p>
        )}
      </div>
      <Field label={t.box.name} name="name" autoComplete="name" maxLength={120} placeholder={t.box.nameHint} value={who.name} set={(name) => change({ name })} error={mistakes.name} />
      <PhoneField value={who.phone} set={(phone) => change({ phone })} error={mistakes.phone} />
      <Field label={t.box.address} name="address" autoComplete="street-address" maxLength={400} placeholder={t.box.addressHint} area value={who.address} set={(address) => change({ address })} error={mistakes.address} />
      {asCompany && (
        <>
          <Field label={t.box.company} name="company" autoComplete="organization" maxLength={200} value={who.company} set={(company) => change({ company })} autoFocus={!who.company} />
          <Field label={t.box.inn} name="inn" inputMode="numeric" autoComplete="off" maxLength={18} value={who.inn} set={(inn) => change({ inn: inn.replace(/[^\d ]/g, "") })} error={mistakes.inn} />
        </>
      )}
      {withComment && <Field label={t.box.comment} name="comment" maxLength={1000} placeholder={t.box.commentHint} area value={comment} set={setComment} autoFocus />}
      {(!asCompany || !withComment) && (
        <div className="row-gap">
          {!asCompany && (
            <button className="chip" type="button" onClick={() => setAsCompany(true)}>
              {t.box.org}
            </button>
          )}
          {!withComment && (
            <button className="chip" type="button" onClick={() => setWithComment(true)}>
              {t.box.comment}
            </button>
          )}
        </div>
      )}

      {shop.payments.length > 0 && (
        <fieldset className="pays">
          <legend className="field-l">{t.box.how}</legend>
          <div className="pays-in">
            {(["invoice", ...shop.payments] as Payment[]).map((p) => (
              <label key={p} className="pay" data-off={p !== "invoice" && Boolean(noCode)}>
                <input type="radio" name="payment" checked={payment === p} disabled={p !== "invoice" && Boolean(noCode)} onChange={() => setPayment(p)} />
                <span>{p === "invoice" ? t.box.invoice : PROVIDERS[p]}</span>
              </label>
            ))}
          </div>
          <p className="field-h">{noCode ? t.box.noCard(variantName(noCode, lang)) : payment === "invoice" ? t.box.invoiceText : t.box.cardText(PROVIDERS[payment])}</p>
        </fieldset>
      )}

      {note && (
        <div className="note bad" role="alert">
          {note.text}
          {note.broken && <SendByHand who={who} comment={comment} />}
        </div>
      )}
      <div>
        <button className="pill dark big" type="submit" aria-disabled={!ok} aria-busy={busy}>
          {busy ? t.box.sending : !ok ? t.box.short(money(left, lang)) : payment === "invoice" ? t.box.order(money(sum, lang)) : t.box.orderPay(money(sum, lang))}
        </button>
        <p className="checkout-small">
          {t.box.after} {t.box.agree}{" "}
          <L className="u" to="/legal/terms">
            {t.box.agreeTerms}
          </L>{" "}
          {t.box.and}{" "}
          <L className="u" to="/legal/privacy">
            {t.box.agreePrivacy}
          </L>
          .
        </p>
      </div>
      {login && (
        <Window label={t.nav.login} close={() => setLogin(false)}>
          <LoginFlow
            title="h2"
            phone={who.phone}
            done={() => {
              setLogin(false);
              // what has been typed stays, the account fills the rest
              const known = startContact();
              const next = Object.fromEntries(Object.entries(who).map(([k, v]) => [k, v.trim() && v.trim() !== "+998" ? v : known[k as keyof Contact]])) as unknown as Contact;
              setWho(next);
              setAsCompany(asCompany || Boolean(next.company || next.inn));
            }}
          />
        </Window>
      )}
    </form>
  );
}

/** The last resort: the order as text, ready to be pasted into the shop's chat. */
function SendByHand({ who, comment }: { who: Contact; comment: string }) {
  const { t, lang } = useLang();
  const [copied, setCopied] = useState(false);
  const send = async () => {
    const lines = Object.entries(box.get()).map(([id, n], i) => {
      const v = variants.get(id)!;
      return `${i + 1}. ${variantName(v, lang)}: ${t.count(n, v.product.unit)}, ${money(priceById(id) * n, lang)}`;
    });
    const text = [t.box.orderText, ...lines, `${t.order.total}: ${money(totals(box.get()).sum, lang)}`, "", who.name, who.phone, who.address, who.company, who.inn, comment].filter((x, i, all) => x || all[i - 1]).join("\n");
    await navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      () => undefined,
    );
    window.open("https://t.me/medicareuz", "_blank", "noopener");
  };
  return (
    <div className="note-act">
      <button className="pill dark small" type="button" onClick={send}>
        {t.errors.sendUs}
      </button>
      {copied && <span role="status">{t.errors.copied}</span>}
    </div>
  );
}
