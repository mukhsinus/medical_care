import { useMemo } from "react";
import type { CSSProperties } from "react";
import { renderWide } from "@/lib/art";
import { inSection, sections } from "@/lib/catalog";
import type { Section, Unit } from "@/lib/catalog";
import { money, unbroken } from "@/lib/format";
import { isInStock } from "@/lib/goods";
import { useHead } from "@/lib/head";
import { tableOf, variantsIn } from "@/lib/tables";
import type { Table } from "@/lib/tables";
import { useLines } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { priceOf, useShop } from "@/state/shop";
import { Arrow, Back } from "@/ui/icons";
import { Strips } from "@/ui/Strips";
import { useNarrow } from "@/ui/useNarrow";
import { SizeTable } from "./SizeTable";

const bare = (name: string) => name.replace(/\u00ad/g, "");

export function SectionPage({ s }: { s: Section }) {
  const { t } = useLang();
  const shop = useShop();
  const narrow = useNarrow();
  const name = bare(t.sections[s.key]);
  const all = inSection(s.key);
  const plain = name.replace(/\u00a0/g, " ");
  const [title, description] = t.meta.section(plain, all.length);
  useHead({ title, description });

  // twelve diameters of tubes do not fit on a phone: there they are cells of an open strip
  const table = useMemo(() => (s.key === "air" && narrow ? null : tableOf(s.key)), [s.key, narrow]);
  const words = t.section.tables[s.key];
  const items = [...(table?.rest ?? all)].sort((a, b) => Number(isInStock(b, shop)) - Number(isInStock(a, shop)));
  const next = sections[(sections.indexOf(s) + 1) % sections.length];

  return (
    <>
      {table && words ? (
        <>
          <SizeTable s={s} name={name} table={table} corner={words.corner} />
          <InBox table={table} what={words.what} unit={s.key === "glove" || s.key === "lab" ? "pack" : "pcs"} />
          <section className="rest">
            <h2 className="h2" style={unbroken(words.rest)}>
              {words.rest}
            </h2>
            <Strips items={items} />
          </section>
        </>
      ) : (
        <>
          <section className="hero" style={{ background: s.color, color: s.ink }}>
            <img className="hero-pic" src={renderWide(s.key)} alt="" />
            <div className="hero-text">
              <L className="go back" to="/catalog">
                <Back /> {t.nav.catalog}
              </L>
              <h1 className="h1">{t.sections[s.key]}</h1>
              <p className="lead">{t.section.hintPlain}</p>
            </div>
          </section>
          <Strips items={items} first={0} />
        </>
      )}
      <L className="next" to={`/catalog/${next.slug}`} style={{ "--c": next.color, background: next.color, color: next.ink } as CSSProperties}>
        <img src={renderWide(next.key)} alt="" loading="lazy" />
        <span>
          <span className="next-small">{t.section.next}</span>
          <span className="next-name">
            {bare(t.sections[next.key])} <Arrow />
          </span>
        </span>
      </L>
    </>
  );
}

function InBox({ table, what, unit }: { table: Table; what: string; unit: Unit }) {
  const { t, lang } = useLang();
  const shop = useShop();
  const lines = useLines();
  let n = 0;
  let sum = 0;
  for (const v of variantsIn(table)) {
    n += lines[v.id] ?? 0;
    sum += (lines[v.id] ?? 0) * priceOf(v, shop);
  }
  return (
    <div className="in-box">
      <div aria-live="polite">{n ? t.section.inBox(what, t.count(n, unit), money(sum, lang)) : t.section.none}</div>
      <L className="pill dark" to="/basket">
        {t.section.openBox}
      </L>
    </div>
  );
}
