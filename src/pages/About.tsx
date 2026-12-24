import type { CSSProperties } from "react";
import { products } from "@/lib/catalog";
import { useHead } from "@/lib/head";
import { L, useLang } from "@/state/lang";
import { openQuick } from "@/ui/quick";

const COLOURS = [
  ["#ffc21a", "#0b1420"],
  ["#ff93b4", "#33071a"],
  ["#2242e6", "#ffffff"],
  ["#0f5b47", "#ffffff"],
];

export default function About() {
  const { t } = useLang();
  const facts = [...t.about.facts, t.about.goods(products.length)];
  useHead({ title: t.nav.about, description: t.about.text });
  return (
    <>
      <section className="page about-top">
        <h1 className="h1">{t.about.title}</h1>
        <p className="lead">{t.about.text}</p>
      </section>
      <ul className="about-facts">
        {facts.map(([big, text], i) => (
          <li key={big} style={{ "--c": COLOURS[i][0], "--i": COLOURS[i][1] } as CSSProperties}>
            <b>{big}</b>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <section className="page">
        <h2 className="h2">{t.about.whyTitle}</h2>
        <ul className="thirds">
          {t.about.why.map(([title, text]) => (
            <li key={title}>
              <h3 className="h3">{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
        <div className="row-gap">
          <button className="pill dark" type="button" onClick={() => openQuick()}>
            {t.about.cta}
          </button>
          <L className="pill line" to="/catalog">
            {t.nav.catalog}
          </L>
        </div>
      </section>
    </>
  );
}
