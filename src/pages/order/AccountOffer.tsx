import { useState } from "react";
import { api } from "@/lib/api";
import { formatPhone } from "@/lib/format";
import { useLang } from "@/state/lang";
import { signIn, useUser } from "@/state/session";
import type { Session } from "@/state/session";
import { PasswordField } from "@/ui/Field";
import { LoginFlow } from "@/ui/LoginFlow";
import { useSend } from "@/ui/useSend";
import { Window } from "@/ui/Window";

/**
 * After the first order the account is already there: only a password is offered, and it can
 * wait. If the number has an account and nobody is logged in, logging in is offered.
 */
export function AccountOffer({ phone, exists }: { phone: string; exists: boolean }) {
  const user = useUser();
  // the panel stays on the screen to say "saved"
  const [fresh] = useState(() => Boolean(user && !user.hasPassword));
  if (!user) return <Enter phone={phone} exists={exists} />;
  return fresh || !user.hasPassword ? <SetPassword /> : null;
}

function SetPassword() {
  const { t } = useLang();
  const user = useUser()!;
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const { busy, error, send } = useSend();
  return (
    <section className="offer" style={{ background: "#ffc21a" }}>
      <div>
        <h2 className="offer-h">{t.order.created}</h2>
        <p>{done ? t.order.passwordSaved : t.order.createdText(formatPhone(user.phone))}</p>
      </div>
      {!done && (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void send(async () => {
              signIn(await api<Session>("/api/user/password", { method: "PATCH", body: { newPassword: password } }));
              setDone(true);
            });
          }}
        >
          <input className="sr" type="text" name="username" autoComplete="username" value={user.phone} readOnly tabIndex={-1} aria-hidden="true" />
          <PasswordField label={t.login.newPassword} value={password} set={setPassword} error={error} autoComplete="new-password" />
          <button className="pill dark" type="submit" aria-busy={busy}>
            {t.account.save}
          </button>
        </form>
      )}
    </section>
  );
}

function Enter({ phone, exists }: { phone: string; exists: boolean }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  return (
    <section className="offer" style={{ background: "#ff9dbb" }}>
      <div>
        <h2 className="offer-h">{exists ? t.order.exists : t.order.guest}</h2>
        <p>{exists ? t.order.existsText : t.order.guestText}</p>
      </div>
      <button className="pill dark" type="button" onClick={() => setOpen(true)}>
        {t.login.enter}
      </button>
      {open && (
        <Window label={t.nav.login} close={() => setOpen(false)}>
          <LoginFlow title="h2" phone={phone} done={() => setOpen(false)} />
        </Window>
      )}
    </section>
  );
}
