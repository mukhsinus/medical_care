import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api } from "@/lib/api";
import { formatPhone, phoneReady } from "@/lib/format";
import { useLang } from "@/state/lang";
import { signIn } from "@/state/session";
import type { Session } from "@/state/session";
import { Field, PasswordField, PhoneField } from "./Field";
import { PHONE, PHONE_LINK } from "./Header";
import { Back } from "./icons";
import { useSend } from "./useSend";

/** What the server knows about a phone number. */
interface Who {
  phone: string;
  known: boolean;
  hasPassword: boolean;
  /** The bot works. */
  telegram: boolean;
  /** The bot has already met this number, so the code comes at once. */
  telegramKnown: boolean;
  /** "k•••@gmail.com", when a letter with a link can be sent. */
  email: string | null;
}
type Step = "phone" | "password" | "code" | "mail" | "help" | "new";
export interface Entered {
  /** The old password was reset because the number has now been confirmed. */
  passwordCleared?: boolean;
  isNew?: boolean;
}
interface StepProps {
  who: Who;
  go: (step: Step) => void;
  enter: (session: Session, extra?: Entered) => void;
}

/**
 * Logging in and signing up are one road: a phone number first, and the next step is
 * chosen by what the server knows about it. Nobody has to remember whether they signed up.
 */
export function LoginFlow({ phone: typed = "", done, title: H = "h1" }: { phone?: string; done: (extra: Entered) => void; title?: "h1" | "h2" }) {
  const { t } = useLang();
  const [phone, setPhone] = useState(() => formatPhone(typed));
  const [who, setWho] = useState<Who | null>(null);
  const [step, setStep] = useState<Step>("phone");
  const { busy, error, setError, send } = useSend();

  const next = () =>
    send(async () => {
      if (!phoneReady(phone)) return setError(t.errors.badPhone);
      const w = await api<Who>("/api/auth/start", { method: "POST", body: { phone } });
      setWho(w);
      setStep(!w.known ? "new" : w.hasPassword ? "password" : w.telegram ? "code" : w.email ? "mail" : "help");
    });
  const enter = (session: Session, extra: Entered = {}) => {
    signIn(session);
    done(extra);
  };

  const titles: Record<Step, string> = {
    phone: t.login.title,
    password: t.login.hello,
    code: t.login.codeTitle,
    mail: t.login.mailTitle,
    help: t.login.helpTitle,
    new: t.login.newTitle,
  };
  const props = who && { who, enter, go: setStep };
  return (
    <div className="login-flow">
      {who && step !== "phone" && (
        <button className="go back" type="button" onClick={() => setStep("phone")}>
          <Back /> {formatPhone(who.phone)}
          <span className="sr">, {t.login.other}</span>
        </button>
      )}
      <H className="login-title">{titles[step]}</H>
      {!props || step === "phone" ? (
        <Form act={next} button={t.login.next} busy={busy}>
          <p className="lead">{t.login.text}</p>
          <PhoneField label={t.login.phone} value={phone} set={setPhone} error={error} autoFocus={matchMedia("(hover: hover)").matches} />
        </Form>
      ) : step === "password" ? (
        <WithPassword {...props} />
      ) : step === "code" ? (
        <WithCode {...props} />
      ) : step === "mail" ? (
        <WithMail {...props} />
      ) : step === "new" ? (
        <Newcomer {...props} />
      ) : (
        <Help who={props.who} go={props.go} />
      )}
    </div>
  );
}

function Form({ act, button, busy, children, after }: { act: () => void; button: string; busy: boolean; children: ReactNode; after?: ReactNode }) {
  return (
    <form
      className="login-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        act();
      }}
    >
      {children}
      <button className="pill dark big" type="submit" aria-busy={busy}>
        {button}
      </button>
      {after}
    </form>
  );
}

/** Tells the browser whose password it is, so that it offers the right one. */
const Whose = ({ phone }: { phone: string }) => <input className="sr" type="text" name="username" autoComplete="username" value={phone} readOnly tabIndex={-1} aria-hidden="true" />;

function WithPassword({ who, go, enter }: StepProps) {
  const { t } = useLang();
  const [password, setPassword] = useState("");
  const { busy, error, setError, send } = useSend();
  const act = () =>
    send(async () => {
      if (!password) return setError(t.login.needPassword);
      enter(await api<Session>("/api/auth/login", { method: "POST", body: { phone: who.phone, password } }));
    });
  return (
    <Form
      act={act}
      button={t.login.enter}
      busy={busy}
      after={
        <div className="login-ways">
          {who.telegram ? (
            <button className="text-btn" type="button" onClick={() => go("code")}>
              {t.login.byCode}
            </button>
          ) : (
            <button className="text-btn" type="button" onClick={() => go(who.email ? "mail" : "help")}>
              {t.login.forgot}
            </button>
          )}
          {who.telegram && who.email && (
            <button className="text-btn" type="button" onClick={() => go("mail")}>
              {t.login.byMail(who.email)}
            </button>
          )}
        </div>
      }
    >
      <Whose phone={who.phone} />
      <PasswordField value={password} set={setPassword} error={error} autoComplete="current-password" autoFocus />
    </Form>
  );
}

function Newcomer({ who, go, enter }: StepProps) {
  const { t } = useLang();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, setError, send } = useSend();
  const act = () =>
    send(async () => {
      if (name.trim().length < 2) return setError(t.errors.needName);
      const s = await api<Session>("/api/auth/signup", { method: "POST", body: { name, phone: who.phone, password: password || undefined } });
      enter(s, { isNew: true });
    });
  const aboutName = error === t.errors.needName;
  return (
    <Form
      act={act}
      button={t.login.create}
      busy={busy}
      after={
        error === t.login.errors.PHONE_TAKEN && (
          <button className="text-btn" type="button" onClick={() => go("phone")}>
            {t.login.enter}
          </button>
        )
      }
    >
      <p className="lead">{t.login.newText}</p>
      <Whose phone={who.phone} />
      <Field label={t.login.name} value={name} set={setName} error={aboutName ? error : ""} name="name" autoComplete="name" maxLength={120} autoFocus />
      <PasswordField label={t.login.newPassword} extra={t.login.optional} value={password} set={setPassword} error={aboutName ? "" : error} hint={t.login.passwordHint} autoComplete="new-password" />
    </Form>
  );
}

interface Request {
  request: string;
  sent: boolean;
  link: string;
  bot: string;
}
const WAIT = 60;

function WithCode({ who, go, enter }: StepProps) {
  const { t, lang } = useLang();
  const [asked, setAsked] = useState<Request | null>(null);
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);
  const { busy, error, setError, send } = useSend();

  const ask = () =>
    send(async () => {
      setCode("");
      setAsked(await api<Request>("/api/auth/code", { method: "POST", body: { phone: who.phone, locale: lang } }));
      setWait(WAIT);
    });
  const first = useRef(ask);
  useEffect(() => {
    void first.current();
  }, []);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const check = (digits: string) =>
    send(async () => {
      if (digits.length !== 6) return setError(t.login.errors.BAD_CODE);
      const { passwordCleared, isNew, ...session } = await api<Session & Entered>("/api/auth/verify", { method: "POST", body: { request: asked!.request, code: digits } });
      enter(session, { passwordCleared, isNew });
    });

  return (
    <Form
      act={() => (asked ? check(code) : ask())}
      button={asked ? t.login.enter : t.login.again}
      busy={busy}
      after={
        <div className="login-ways">
          {asked && (
            <button className="text-btn" type="button" disabled={wait > 0} onClick={ask}>
              {wait ? t.login.againIn(wait) : t.login.again}
            </button>
          )}
          {who.hasPassword && (
            <button className="text-btn" type="button" onClick={() => go("password")}>
              {t.login.byPassword}
            </button>
          )}
          {who.email && (
            <button className="text-btn" type="button" onClick={() => go("mail")}>
              {t.login.byMail(who.email)}
            </button>
          )}
        </div>
      }
    >
      <p className="lead">{!asked ? "\u00a0" : asked.sent ? t.login.codeSent : t.login.codeOpen(asked.bot)}</p>
      {asked && !asked.sent && (
        <a className="pill big login-tg" href={asked.link} target="_blank" rel="noreferrer">
          {t.login.openTelegram}
        </a>
      )}
      <Field
        label={t.login.code}
        value={code}
        set={(text) => {
          const digits = text.replace(/\D/g, "").slice(0, 6);
          setCode(digits);
          if (digits.length === 6 && digits !== code && asked) void check(digits);
        }}
        error={error}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus={asked?.sent}
        placeholder="000000"
        className="login-code"
      />
    </Form>
  );
}

function WithMail({ who, go }: StepProps) {
  const { t, lang } = useLang();
  const [sent, setSent] = useState(false);
  const { busy, error, send } = useSend();
  const act = () =>
    send(async () => {
      await api("/api/auth/forgot-password", { method: "POST", body: { phone: who.phone, locale: lang } });
      setSent(true);
    });
  return (
    <div className="login-form">
      {sent ? (
        <p className="note good" role="status">
          {t.login.mailSent(who.email ?? "")}
        </p>
      ) : (
        <button className="pill dark big" type="button" aria-busy={busy} onClick={act}>
          {t.login.byMail(who.email ?? "")}
        </button>
      )}
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
      <div className="login-ways">
        <button className="text-btn" type="button" onClick={() => go("help")}>
          {t.login.noMail}
        </button>
      </div>
    </div>
  );
}

function Help({ who, go }: { who: Who; go: (step: Step) => void }) {
  const { t } = useLang();
  return (
    <div className="login-form">
      <p className="lead">{t.login.noWay}</p>
      <a className="pill dark big" href={PHONE_LINK}>
        {PHONE}
      </a>
      <a className="pill line big" href="https://t.me/medicareuz" target="_blank" rel="noreferrer">
        {t.ask.telegram}
      </a>
      {who.hasPassword && (
        <div className="login-ways">
          <button className="text-btn" type="button" onClick={() => go("password")}>
            {t.login.byPassword}
          </button>
        </div>
      )}
    </div>
  );
}
