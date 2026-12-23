import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import { formatPhone, phoneReady } from "@/lib/format";
import { useLang } from "@/state/lang";
import { reloadUser, saveContact, signIn, updateUser } from "@/state/session";
import type { Session, User } from "@/state/session";
import { useShop } from "@/state/shop";
import { Field, PasswordField, PhoneField } from "@/ui/Field";
import { Check } from "@/ui/icons";
import { useSend } from "@/ui/useSend";

/** Typed once, then put into every order. */
export function Data({ user }: { user: User }) {
  return (
    <div className="data">
      <Person user={user} />
      <div className="data-side">
        <Password user={user} />
        <Telegram user={user} />
      </div>
    </div>
  );
}

const formOf = (u: User) => ({ name: u.name, phone: formatPhone(u.phone), addressText: u.addressText, company: u.company, inn: u.inn, email: u.email });
type FormData = ReturnType<typeof formOf>;

function Person({ user }: { user: User }) {
  const { t } = useLang();
  const [form, setForm] = useState(() => formOf(user));
  const [mistake, setMistake] = useState<{ field: keyof FormData; text: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const { busy, error, send } = useSend();
  const change = (key: keyof FormData) => (value: string) => {
    setForm({ ...form, [key]: value });
    setSaved(false);
    if (mistake?.field === key) setMistake(null);
  };
  const field = (key: keyof FormData) => ({ value: form[key], set: change(key), error: mistake?.field === key ? mistake.text : "" });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const inn = form.inn.replace(/\D/g, "");
    if (form.name.trim().length < 2) return setMistake({ field: "name", text: t.errors.needName });
    if (!phoneReady(form.phone)) return setMistake({ field: "phone", text: t.errors.badPhone });
    if (inn && inn.length !== 9 && inn.length !== 14) return setMistake({ field: "inn", text: t.errors.badInn });
    setMistake(null);
    void send(async () => {
      try {
        const { user: fresh } = await api<{ user: User }>("/api/user/profile", { method: "PATCH", body: form });
        updateUser({ ...user, ...fresh });
        setForm(formOf(fresh));
        saveContact({ name: fresh.name, phone: fresh.phone, address: fresh.addressText, company: fresh.company, inn: fresh.inn });
        setSaved(true);
      } catch (err) {
        const field = err instanceof ApiError && ({ PHONE_TAKEN: "phone", BAD_PHONE: "phone", EMAIL_TAKEN: "email", BAD_EMAIL: "email", NEED_NAME: "name" } as const)[err.code];
        if (!field) throw err;
        setMistake({ field, text: t.login.errors[(err as ApiError).code] });
      }
    });
  };
  return (
    <form className="data-form" noValidate onSubmit={submit}>
      <div>
        <h2 className="cab-h">{t.account.dataTitle}</h2>
        <p className="lead">{t.account.dataText}</p>
      </div>
      <Field label={t.box.name} name="name" autoComplete="name" maxLength={120} {...field("name")} />
      <PhoneField {...field("phone")} />
      <Field label={t.box.address} name="address" autoComplete="street-address" maxLength={400} placeholder={t.box.addressHint} area {...field("addressText")} />
      <Field label={t.box.company} name="company" autoComplete="organization" maxLength={200} {...field("company")} />
      <Field label={t.box.inn} name="inn" inputMode="numeric" autoComplete="off" maxLength={18} {...field("inn")} />
      <Field label={t.account.mail} name="email" type="email" autoComplete="email" maxLength={200} hint={t.account.mailHint} {...field("email")} />
      <button className="pill dark big" type="submit" aria-busy={busy}>
        {saved ? (
          <>
            <Check /> {t.account.saved}
          </>
        ) : (
          t.account.save
        )}
      </button>
      <span className="sr" role="status">
        {saved && t.account.saved}
      </span>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function Password({ user }: { user: User }) {
  const { t } = useLang();
  const [old, setOld] = useState("");
  const [fresh, setFresh] = useState("");
  const [mistake, setMistake] = useState("");
  const [saved, setSaved] = useState(false);
  const { busy, error, setError, send } = useSend();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setMistake("");
    setSaved(false);
    void send(async () => {
      if (!user.canSetPassword && !old) return setMistake(t.login.needPassword);
      if (fresh.length < 6) return setError(t.login.errors.SHORT_PASSWORD);
      try {
        const session = await api<Session>("/api/user/password", { method: "PATCH", body: { currentPassword: old || undefined, newPassword: fresh } });
        signIn({ ...session, user: { ...user, ...session.user } });
        setOld("");
        setFresh("");
        setSaved(true);
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== "BAD_PASSWORD") throw err;
        setMistake(t.account.wrongOld);
      }
    });
  };
  return (
    <form className="data-form" noValidate onSubmit={submit}>
      <h2 className="cab-h">{user.hasPassword ? t.account.changePassword : t.account.setPassword}</h2>
      <input className="sr" type="text" name="username" autoComplete="username" value={user.phone} readOnly tabIndex={-1} aria-hidden="true" />
      {!user.canSetPassword && <PasswordField label={t.account.oldPassword} value={old} set={setOld} error={mistake} autoComplete="current-password" />}
      <PasswordField label={t.account.freshPassword} value={fresh} set={setFresh} error={error} hint={t.login.passwordShort} autoComplete="new-password" />
      <button className="pill dark" type="submit" aria-busy={busy}>
        {t.account.save}
      </button>
      {saved && (
        <p className="note good" role="status">
          {t.account.passwordSaved}
        </p>
      )}
    </form>
  );
}

function Telegram({ user }: { user: User }) {
  const { t, lang } = useLang();
  const { bot } = useShop();
  // the person comes back from the bot, and the page already knows
  useEffect(() => {
    void reloadUser();
    const back = () => document.visibilityState === "visible" && void reloadUser();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  if (!bot) return null;
  return (
    <section className="data-tg">
      <h2 className="cab-h">Telegram</h2>
      <p className="lead">{user.telegram ? t.account.telegramOn : t.account.telegramOff}</p>
      {!user.telegram && (
        <a className="pill login-tg" href={`https://t.me/${bot}?start=news_${lang}`} target="_blank" rel="noreferrer">
          {t.account.connect}
        </a>
      )}
    </section>
  );
}
