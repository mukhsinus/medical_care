import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { useSearchParams } from "react-router";
import { formatPhone } from "@/lib/format";
import { useHead } from "@/lib/head";
import { L, useLang } from "@/state/lang";
import { signOut, useUser } from "@/state/session";
import type { User } from "@/state/session";
import { Data } from "./account/Data";
import { Entry } from "./account/Entry";
import { Orders } from "./account/Orders";

/** Orders first: that is what people come here for. */
export default function Account() {
  const { t } = useLang();
  const user = useUser();
  useHead({ title: user ? t.nav.orders : t.login.title, hidden: true });
  return user ? <Cabinet user={user} /> : <Entry />;
}

function Cabinet({ user }: { user: User }) {
  const { t } = useLang();
  const [params] = useSearchParams();
  const data = params.get("tab") === "data";
  const top = useRef<HTMLHeadingElement>(null);
  // after logging in the reader of the screen starts from the name, not from the vanished form
  useEffect(() => top.current?.focus({ preventScroll: true }), []);
  return (
    <div className="cab">
      <div className="cab-top">
        <p className="cab-phone">{formatPhone(user.phone)}</p>
        <h1 className="cab-name" ref={top} tabIndex={-1} style={{ "--n": Math.max(9, user.name.length) } as CSSProperties}>
          {user.name}
        </h1>
        <nav className="cab-tabs" aria-label={t.login.title}>
          <L className="pill line small" to="/account" replace aria-current={data ? undefined : "page"}>
            {t.account.orders}
          </L>
          <L className="pill line small" to="/account?tab=data" replace aria-current={data ? "page" : undefined}>
            {t.account.data}
          </L>
          {user.role === "admin" && (
            <a className="pill line small" href="/admin">
              {t.account.admin}
            </a>
          )}
          <button className="text-btn" type="button" onClick={() => void signOut()}>
            {t.account.out}
          </button>
        </nav>
      </div>
      {data ? <Data user={user} /> : <Orders />}
    </div>
  );
}
