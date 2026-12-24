import { useState } from "react";
import { api } from "@/lib/api";
import { useLang } from "@/state/lang";
import { signIn } from "@/state/session";
import type { Session, User } from "@/state/session";
import { PasswordField } from "./Field";
import { Form, Whose } from "./LoginFlow";
import type { Why } from "./newPassword";
import { useSend } from "./useSend";
import { Window } from "./Window";

/** The door is already open: a new password is only offered. */
export default function PasswordWindow({ why, user, close }: { why: Why; user: User; close: () => void }) {
  const { t } = useLang();
  const [password, setPassword] = useState("");
  const { busy, error, send } = useSend();
  const act = () =>
    send(async () => {
      signIn(await api<Session>("/api/user/password", { method: "PATCH", body: { newPassword: password } }));
      close();
    });
  return (
    <Window label={t.login.freshTitle} close={close}>
      <div className="login-flow">
        <h2 className="login-title">{t.login.freshTitle}</h2>
        <Form
          act={act}
          button={t.account.save}
          busy={busy}
          after={
            <div className="login-ways">
              <button className="text-btn" type="button" onClick={close}>
                {t.login.later}
              </button>
            </div>
          }
        >
          <p className="lead">{why === "cleared" ? t.login.cleared : t.login.freshText}</p>
          <Whose phone={user.phone} />
          <PasswordField label={t.login.newPassword} value={password} set={setPassword} error={error} hint={t.login.passwordShort} autoComplete="new-password" autoFocus />
        </Form>
      </div>
    </Window>
  );
}
