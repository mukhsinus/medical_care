import { useDeferredValue, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useSearchParams } from "react-router";
import { inSection, products, sections, variants } from "@/lib/catalog";
import { isInStock } from "@/lib/goods";
import { useHead } from "@/lib/head";
import { findProducts } from "@/lib/parse";
import { L, useLang } from "@/state/lang";
import { useShop } from "@/state/shop";
import { Arrow, Cross, Search } from "@/ui/icons";
import { openQuick } from "@/ui/quick";
import { Strips } from "@/ui/Strips";

/** The whole price list with a quantity field in every line. */
export default function Catalog() {
  const { t } = useLang();
  const shop = useShop();
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get("q") ?? "");
  const stockOnly = params.get("stock") === "1";
  const query = useDeferredValue(text.trim());
  useHead({ title: stockOnly ? t.stock.title.replace(/\u00a0/g, " ") : t.catalog.title, description: t.catalog.text(products.length, variants.size) });

  const change = (q: string, stock: boolean) => {
    setText(q);
    setParams({ ...(q.trim() ? { q: q.trim() } : {}), ...(stock ? { stock: "1" } : {}) }, { replace: true, preventScrollReset: true });
  };
  const found = useMemo(() => (query.length > 1 ? findProducts(query) : null), [query]);
  const show = (list: typeof products) => (stockOnly ? list.filter((p) => isInStock(p, shop)) : list);
  const groups = sections.map((s) => ({ s, items: show(inSection(s.key)) })).filter((g) => g.items.length);
  const hits = found && show(found);

  return (
    <>
      <div className="list-top">
        <h1 className="h1">{stockOnly ? t.stock.title : t.catalog.title}</h1>
        <p className="lead">{stockOnly ? t.stock.text : t.catalog.text(products.length, variants.size)}</p>
        <div className="search">
          <Search />
          <input type="search" aria-label={t.catalog.find} placeholder={t.catalog.find} autoComplete="off" enterKeyHint="search" value={text} onChange={(e) => change(e.target.value, stockOnly)} />
          {text && (
            <button className="icon-btn" type="button" aria-label={t.ask.clear} onClick={() => change("", stockOnly)}>
              <Cross />
            </button>
          )}
        </div>
        <div className="list-chips">
          <button className="chip" type="button" aria-pressed={stockOnly} onClick={() => change(text, !stockOnly)}>
            {t.nav.stock}
          </button>
          <button className="chip" type="button" onClick={() => openQuick("", { pick: true })}>
            {t.ask.list}
          </button>
        </div>
      </div>
      {hits ? (
        <section className="list-found" aria-live="polite">
          <h2 className="h3">{hits.length ? t.catalog.found(hits.length) : t.catalog.none}</h2>
          {hits.length > 0 ? (
            <Strips key={query} items={hits} first={0} />
          ) : (
            <a className="pill dark" href="https://t.me/medicareuz">
              {t.ask.telegram}
            </a>
          )}
        </section>
      ) : (
        <>
          <nav className="list-nav" aria-label={t.wall.aria}>
            {groups.map(({ s }) => (
              <a key={s.key} href={`#${s.slug}`} style={{ background: s.color, color: s.ink }}>
                {t.sections[s.key].replace(/\u00ad/g, "")}
              </a>
            ))}
          </nav>
          {groups.map(({ s, items }) => (
            <section key={s.key} id={s.slug} className="list-group" style={{ "--c": s.color, "--i": s.ink } as CSSProperties}>
              <h2>
                <L to={`/catalog/${s.slug}`}>
                  <span>{t.sections[s.key].replace(/\u00ad/g, "")}</span>
                  <span className="list-count">
                    {t.goods(items.length)} <Arrow />
                  </span>
                </L>
              </h2>
              <Strips items={items} />
            </section>
          ))}
        </>
      )}
    </>
  );
}
