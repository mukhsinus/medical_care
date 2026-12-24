import { Navigate, NavLink, Route, Routes, useLocation } from "react-router";
import { useHead } from "@/lib/head";
import logo from "@/assets/design/logo.webp";
import { LangProvider } from "@/state/lang";
import { signOut, useUser } from "@/state/session";
import { CrashGuard } from "@/ui/CrashGuard";
import { LoginFlow } from "@/ui/LoginFlow";
import { PasswordOffer } from "@/ui/newPassword";
import { Clients } from "./Clients";
import { Orders } from "./Orders";
import { Settings } from "./Settings";
import { Stock } from "./Stock";
import type { OrderPage } from "./types";
import { useList } from "./useList";
import "@/styles/admin.css";

/** The managers' side of the shop. It is in Russian only. */
export default function Admin() {
  return (
    <LangProvider lang="ru">
      <Frame />
      <PasswordOffer />
    </LangProvider>
  );
}

const PARTS: [string, string, string?][] = [
  ["orders", "Заказы"],
  ["stock", "Остатки", " и цены"],
  ["clients", "Клиенты"],
  ["settings", "Настройки"],
];

/** The menu. It shows how many orders nobody has looked at yet, and the title of the tab does too. */
function Menu({ title }: { title: string }) {
  const { data } = useList<OrderPage>("/api/admin/orders?limit=1");
  const fresh = data?.counts.new ?? 0;
  useHead({ title: `${fresh ? `(${fresh}) ` : ""}${title} · Medicare`, hidden: true });
  return (
    <nav className="adm-nav" aria-label="Управление магазином">
      {PARTS.map(([key, name, more]) => (
        <NavLink key={key} to={`/admin/${key}`}>
          {name}
          {more && <span className="adm-more">{more}</span>}
          {key === "orders" && fresh > 0 && <b aria-label={`новых: ${fresh}`}>{fresh}</b>}
        </NavLink>
      ))}
    </nav>
  );
}

/** Before the way in there is nothing to count. */
function Title() {
  useHead({ title: "Вход для менеджеров · Medicare", hidden: true });
  return null;
}

function Frame() {
  const user = useUser();
  const { pathname } = useLocation();
  const part = PARTS.find(([key]) => pathname.startsWith(`/admin/${key}`));
  const manager = user?.role === "admin";
  return (
    <div className="adm">
      <header className="adm-head">
        <a className="adm-logo" href="/ru">
          <img src={logo} width={300} height={71} alt="Medicare, открыть магазин" />
        </a>
        {manager ? <Menu title={part ? part[1] + (part[2] ?? "") : "Управление"} /> : <Title />}
        {user && (
          <button className="text-btn" type="button" onClick={() => void signOut()}>
            Выйти
          </button>
        )}
      </header>
      <main id="content">
        <CrashGuard key={pathname}>
          {manager ? (
            <Routes>
              <Route path="orders/:id?" element={<Orders />} />
              <Route path="stock" element={<Stock />} />
              <Route path="clients/:id?" element={<Clients />} />
              <Route path="settings" element={<Settings />} />
              {/* addresses of the previous version */}
              <Route path="users" element={<Navigate to="/admin/clients" replace />} />
              <Route path="*" element={<Navigate to="/admin/orders" replace />} />
            </Routes>
          ) : user ? (
            <section className="page">
              <h1 className="h2">Сюда можно только менеджерам</h1>
              <p className="lead">Вы вошли как {user.name}. Войдите под номером менеджера.</p>
              <div className="row-gap">
                <button className="pill dark" type="button" onClick={() => void signOut()}>
                  Войти под другим номером
                </button>
              </div>
            </section>
          ) : (
            <section className="page adm-login">
              <LoginFlow />
            </section>
          )}
        </CrashGuard>
      </main>
    </div>
  );
}
