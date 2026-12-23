import { L, useLang } from "@/state/lang";
import { useShop } from "@/state/shop";
import { PHONE, PHONE_LINK } from "./Header";

export function Footer() {
  const { t } = useLang();
  const firm = useShop((s) => s.company);
  return (
    <footer className="foot">
      <a className="foot-num" href={PHONE_LINK}>
        {PHONE}
      </a>
      <div className="foot-row">
        <span>{t.foot.hours}</span>
        <a className="u" href="https://t.me/medicareuz">
          Telegram: medicareuz
        </a>
        <span>{t.foot.delivery}</span>
        <span>{t.foot.since}</span>
      </div>
      <div className="foot-row foot-small">
        <nav className="foot-links" aria-label={t.nav.menu}>
          <L to="/catalog">{t.nav.catalog}</L>
          <L to="/about">{t.nav.about}</L>
          <L to="/contacts">{t.nav.contacts}</L>
          <a href="https://instagram.com/medicareuz">Instagram</a>
          <L to="/legal/privacy">{t.foot.privacy}</L>
          <L to="/legal/terms">{t.foot.terms}</L>
        </nav>
        <span>
          {t.foot.made} <a href="https://pakhlavon.dev">pakhlavon.dev</a> & <a href="https://mukhsinus.dev">mukhsinus.dev</a>
        </span>
        {firm && (
          <span className="foot-firm">
            {firm.name}, {t.box.inn} {firm.inn}
            {firm.address && `, ${firm.address}`}
          </span>
        )}
      </div>
    </footer>
  );
}
