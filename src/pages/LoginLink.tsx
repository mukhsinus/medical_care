import { useNavigate, useSearchParams } from "react-router";
import { api } from "@/lib/api";
import { useHead } from "@/lib/head";
import { L, useLang } from "@/state/lang";
import { signIn } from "@/state/session";
import type { Session } from "@/state/session";
import { offerPassword } from "@/ui/newPassword";
import { useSend } from "@/ui/useSend";

/**
 * A one-time link from a letter or from a manager. It works after a press: programs that
 * look through messages open links too, and would use it up.
 */
export default function LoginLink() {
  const { t, to } = useLang();
  const go = useNavigate();
  const [params] = useSearchParams();
  const { busy, error, send } = useSend();
  useHead({ title: t.login.linkTitle, hidden: true });
  const enter = () =>
    send(async () => {
      signIn(await api<Session>("/api/auth/link", { method: "POST", body: { id: params.get("id"), token: params.get("token") } }));
      await go(to("/account"), { replace: true });
      offerPassword("link");
    });
  return (
    <section className="page">
      <h1 className="h1">{t.login.linkTitle}</h1>
      <p className="lead">{error || t.login.linkText}</p>
      <div className="row-gap">
        {error === t.login.errors.LINK_EXPIRED ? (
          <L className="pill dark" to="/account">
            {t.login.linkNew}
          </L>
        ) : (
          <button className="pill dark" type="button" aria-busy={busy} onClick={enter}>
            {t.login.enter}
          </button>
        )}
      </div>
    </section>
  );
}
