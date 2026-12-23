import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import logo from "@/assets/design/logo.webp";
import { inSection, LANGS, sections } from "@/lib/catalog";
import type { Lang } from "@/lib/catalog";
import { fmt, money } from "@/lib/format";
import { say, useBumps, useTotals } from "@/state/box";
import { L, loadDict, useLang } from "@/state/lang";
import { useUser } from "@/state/session";
import { Arrow, Burger, Cross, Down, Person, Search } from "./icons";
import { openQuick } from "./quick";

export const PHONE = "+998 55 901 3022";
export const PHONE_LINK = "tel:+998559013022";
const LANG_NAMES: Record<Lang, string> = { ru: "Русский", uz: "O‘zbekcha", en: "English" };

export function Header() {
  const { t } = useLang();
  const user = useUser();
  const [menu, setMenu] = useState(false);
  const { pathname, search } = useLocation();
  const inCatalog = /^\/[^/]+\/catalog\/?$/.test(pathname);
  const stock = /[?&]stock=1/.test(search);

  return (
    <>
      <a className="skip" href="#content">
        {t.nav.skip}
      </a>
      <header className="head">
        <button className="icon-btn head-menu" type="button" aria-label={t.nav.menu} aria-expanded={menu} onClick={() => setMenu(true)}>
          <Burger />
        </button>
        <L to="/" className="logo" aria-label={t.nav.home}>
          <img src={logo} alt="Medicare" width={184} height={36} />
        </L>
        <nav className="nav" aria-label={t.nav.main}>
          <L to="/catalog" aria-current={inCatalog && !stock ? "page" : undefined}>
            {t.nav.catalog}
          </L>
          <L to="/catalog?stock=1" aria-current={inCatalog && stock ? "page" : undefined}>
            {t.nav.stock}
          </L>
          <L to="/#org">{t.nav.org}</L>
        </nav>
        <button className="find" type="button" onClick={() => openQuick()}>
          <Search width={20} height={20} />
          <span>{t.nav.quick}</span>
        </button>
        <a className="tel" href={PHONE_LINK}>
          {PHONE}
        </a>
        <LangSelect />
        <L to="/account" className="who" aria-label={user ? t.nav.orders : t.nav.login}>
          <Person />
          <span>{user ? t.nav.orders : t.nav.login}</span>
        </L>
        <BoxLink />
      </header>
      {menu && <Menu close={() => setMenu(false)} />}
    </>
  );
}

/** The words come first, then the page turns: no blank screen in between. */
function useSwitchLang() {
  const { pathname, search, hash } = useLocation();
  const { t } = useLang();
  const go = useNavigate();
  return (lang: Lang) =>
    loadDict(lang).then(
      () => go(pathname.replace(/^\/[^/]+/, `/${lang}`) + search + hash, { replace: true, preventScrollReset: true }),
      () => say(t.errors.noNet),
    );
}

function LangSelect() {
  const { lang, t } = useLang();
  const change = useSwitchLang();
  return (
    <label className="lang">
      <span className="sr">{t.nav.lang}</span>
      <select value={lang} onChange={(e) => change(e.target.value as Lang)}>
        {LANGS.map((l) => (
          <option key={l} value={l}>
            {LANG_NAMES[l]}
          </option>
        ))}
      </select>
      <span aria-hidden="true">{lang.toUpperCase()}</span>
      <Down />
    </label>
  );
}

/** The box in the corner: it fills up to the minimum order and jumps when something falls in. */
function BoxLink() {
  const { t, lang } = useLang();
  const { sum, left, ok, part, empty } = useTotals();
  const bumps = useBumps();
  const level = part * 27;
  return (
    <L to="/basket" className="cart">
      <svg className={bumps ? `bump${bumps % 2}` : undefined} width="46" height="46" viewBox="0 0 46 46" fill="none" aria-hidden="true">
        <rect className="cart-level" x="7" y="11.5" width="32" height="27" style={{ transform: `scaleY(${(level / 27).toFixed(3)})` }} fill={ok ? "#167c47" : "#ff6a13"} />
        <path d="M5 9v31.5h36V9" stroke="#0b1420" strokeWidth="4" />
      </svg>
      <span className="cart-text">
        {empty ? (
          <>
            <b>{t.head.box}</b>
            <span>{t.head.empty}</span>
          </>
        ) : (
          <>
            <span className="sr">{t.head.box}: </span>
            <b>{money(sum, lang)}</b>
            <span>
              {ok ? t.head.ready : t.head.need(fmt(left))}
              {!ok && <span className="cart-long">{t.head.toOrder}</span>}
            </span>
          </>
        )}
      </span>
    </L>
  );
}

function Menu({ close }: { close: () => void }) {
  const { t, lang } = useLang();
  const user = useUser();
  const change = useSwitchLang();
  const { key } = useLocation();
  const ref = useRef<HTMLDialogElement>(null);
  const first = useRef(key);

  useEffect(() => {
    ref.current?.showModal();
    document.body.classList.add("still");
    return () => document.body.classList.remove("still");
  }, []);
  // any chosen link closes the menu
  useEffect(() => {
    if (key !== first.current) close();
  }, [key, close]);

  return (
    <dialog className="menu" ref={ref} onClose={close} aria-label={t.nav.menu}>
      <div className="menu-top">
        <div className="menu-langs" role="group" aria-label={t.nav.lang}>
          {LANGS.map((l) => (
            <button key={l} type="button" aria-pressed={l === lang} onClick={() => change(l)}>
              {LANG_NAMES[l]}
            </button>
          ))}
        </div>
        <button className="icon-btn" type="button" aria-label={t.nav.close} onClick={close}>
          <Cross />
        </button>
      </div>
      <nav aria-label={t.nav.main}>
        <div className="menu-main">
          <button
            type="button"
            onClick={() => {
              close();
              openQuick();
            }}
          >
            {t.nav.quick}
          </button>
          <L to="/account">{user ? t.nav.orders : t.nav.login}</L>
          <L to="/catalog?stock=1">{t.nav.stock}</L>
        </div>
        <ul className="menu-list">
          {sections.map((s) => (
            <li key={s.key}>
              <L to={`/catalog/${s.slug}`} style={{ background: s.color, color: s.ink }}>
                <span>{t.sections[s.key].replace(/\u00ad/g, "")}</span>
                <span>{inSection(s.key).length}</span>
              </L>
            </li>
          ))}
        </ul>
        <div className="menu-more">
          <L to="/catalog">
            {t.catalog.title} <Arrow />
          </L>
          <L to="/#org">{t.nav.org}</L>
          <L to="/about">{t.nav.about}</L>
          <L to="/contacts">{t.nav.contacts}</L>
          <a href={PHONE_LINK}>{PHONE}</a>
          <a href="https://t.me/medicareuz">Telegram</a>
        </div>
      </nav>
    </dialog>
  );
}
