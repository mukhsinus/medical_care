import type { CSSProperties } from "react";
import { useHead } from "@/lib/head";
import { isOpen } from "@/lib/hours";
import { useLang } from "@/state/lang";
import { useShop } from "@/state/shop";
import { PHONE, PHONE_LINK } from "@/ui/Header";
import { Arrow, Down } from "@/ui/icons";

const SECOND = "+998 99 701 3022";
/** In the order of the cities in the texts. */
const REGIONS = [
  ["+998 77 404 3022", "#ff93b4", "#33071a"],
  ["+998 77 705 3022", "#ffc21a", "#0b1420"],
  ["+998 77 377 3022", "#2242e6", "#ffffff"],
];
const MAIL = "medicareuz2023@gmail.com";
const MAP = "https://maps.google.com/maps?q=41.159574,69.251526&ll=41.159574,69.251526&z=16";
const call = (phone: string) => `tel:${phone.replace(/ /g, "")}`;

export default function Contacts() {
  const { t } = useLang();
  const c = t.contacts;
  const open = isOpen();
  const { office } = useShop();
  useHead({ title: t.nav.contacts, description: `${c.title}: ${PHONE}. ${t.foot.hours}` });
  return (
    <div className="contacts">
      <section className="page">
        <h1 className="h1">{c.title}</h1>
        <p className="now" data-open={open}>
          {open ? c.open : c.shut}
        </p>
        <a className="tel-big" href={PHONE_LINK}>
          {PHONE}
        </a>
        <a className="tel-big" href={call(SECOND)}>
          {SECOND}
        </a>
      </section>

      <h2 className="sr">{c.regions}</h2>
      <ul className="regions">
        {REGIONS.map(([phone, colour, ink], i) => (
          <li key={phone}>
            <a href={call(phone)} style={{ "--c": colour, "--i": ink } as CSSProperties}>
              <span>{c.cities[i]}</span>
              <b>{phone}</b>
            </a>
          </li>
        ))}
      </ul>

      <section className="page thirds">
        <div>
          <h2 className="h3">{c.write}</h2>
          <a className="go" href="https://t.me/medicareuz" target="_blank" rel="noreferrer">
            Telegram <Arrow />
          </a>
          <a className="go" href="https://instagram.com/medicareuz" target="_blank" rel="noreferrer">
            Instagram <Arrow />
          </a>
          <a className="go" href={`mailto:${MAIL}`}>
            {MAIL}
          </a>
        </div>
        <div>
          <h2 className="h3">{c.hours}</h2>
          <dl className="week">
            {c.week.map(([day, time]) => (
              <div key={day}>
                <dt>{day}</dt>
                <dd>{time}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h2 className="h3">{c.office}</h2>
          <p>{office || c.officeText}</p>
          <a className="go" href={MAP} target="_blank" rel="noreferrer">
            {c.route} <Arrow />
          </a>
        </div>
      </section>

      <section className="page faq" id="faq">
        <h2 className="h2">{c.faq}</h2>
        <ul>
          {c.questions.map(([q, a]) => (
            <li key={q}>
              <details name="faq">
                <summary>
                  {q} <Down width={28} height={18} />
                </summary>
                <p>{a}</p>
              </details>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
