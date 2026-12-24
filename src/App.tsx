import { Suspense, useEffect } from "react";
import { Navigate, Outlet, Route, Routes, useLocation, useParams, useSearchParams } from "react-router";
import { LEGACY_CATEGORY, section } from "@/lib/catalog";
import { lazyPart, loadEarly, soon } from "@/lib/part";
import { useScrollPlace } from "@/lib/scroll";
import { guessLang, isLang, LangProvider, rememberLang, useLang } from "@/state/lang";
import { reloadUser } from "@/state/session";
import { useShopUpdates } from "@/state/shop";
import { CrashGuard } from "@/ui/CrashGuard";
import { Footer } from "@/ui/Footer";
import { Header } from "@/ui/Header";
import { PasswordOffer } from "@/ui/newPassword";
import { QuickOrder } from "@/ui/quick";
import { UndoBar } from "@/ui/UndoBar";

const Home = lazyPart(() => import("@/pages/Home"));
const Catalog = lazyPart(soon(() => import("@/pages/Catalog")));
const Shelf = lazyPart(soon(() => import("@/pages/Shelf")));
const Box = lazyPart(soon(() => import("@/pages/Box")));
const Order = lazyPart(soon(() => import("@/pages/Order")));
const LoginLink = lazyPart(() => import("@/pages/LoginLink"));
const Account = lazyPart(soon(() => import("@/pages/Account")));
const About = lazyPart(() => import("@/pages/About"));
const Contacts = lazyPart(() => import("@/pages/Contacts"));
const Legal = lazyPart(() => import("@/pages/Legal"));
const NotFound = lazyPart(() => import("@/pages/NotFound"));
const Admin = lazyPart(() => import("@/pages/admin/Admin"));

export default function App() {
  useScrollPlace();
  useShopUpdates();
  useEffect(() => {
    void reloadUser();
    return loadEarly();
  }, []);

  return (
    <Suspense fallback={<div className="blank" />}>
      <Routes>
        <Route path="/" element={<Navigate to={`/${guessLang()}`} replace />} />
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/:lang" element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="catalog" element={<CatalogOrOldLink />} />
          <Route path="catalog/:slug" element={<Shelf />} />
          <Route path="basket" element={<Box />} />
          <Route path="order/:id/:key?" element={<Order />} />
          {/* logging in, signing up and a forgotten password are one road, and it starts in the account */}
          <Route path="login" element={<Navigate to="../account" replace />} />
          <Route path="forgot-password" element={<Navigate to="../account" replace />} />
          <Route path="reset-password" element={<LoginLink />} />
          <Route path="account" element={<Account />} />
          <Route path="about" element={<About />} />
          <Route path="contacts" element={<Contacts />} />
          <Route path="legal/:doc" element={<Legal />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

function Shell() {
  const { lang } = useParams();
  const { pathname, search } = useLocation();
  const known = isLang(lang);
  useEffect(() => {
    if (known) rememberLang(lang);
  }, [known, lang]);
  // an address without a language: /catalog -> /uz/catalog
  if (!known) return <Navigate to={`/${guessLang()}${pathname}${search}`} replace />;
  return (
    <LangProvider lang={lang}>
      <Header />
      <main id="content">
        <Page key={pathname} />
      </main>
      <Footer />
      <UndoBar />
      <QuickOrder />
      <PasswordOffer />
    </LangProvider>
  );
}

function Page() {
  const { t } = useLang();
  return (
    <CrashGuard t={t}>
      <Suspense fallback={<div className="blank" />}>
        <Outlet />
      </Suspense>
    </CrashGuard>
  );
}

/** Links of the previous site: ?category=injection and ?search=... */
function CatalogOrOldLink() {
  const { lang } = useParams();
  const [params] = useSearchParams();
  const category = LEGACY_CATEGORY[params.get("category") ?? ""];
  const search = params.get("search");
  if (search) return <Navigate to={`/${lang}/catalog?q=${encodeURIComponent(search)}`} replace />;
  if (category) return <Navigate to={`/${lang}/catalog/${section(category).slug}`} replace />;
  return <Catalog />;
}
