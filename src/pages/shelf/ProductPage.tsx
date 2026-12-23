import { Suspense, use, useState } from "react";
import type { CSSProperties } from "react";
import { useSearchParams } from "react-router";
import { renderWide, SCENES } from "@/lib/art";
import { colourName, inSection, LIGHT, mix, paint, photoUrl, picturesOf, productName, say, section, sizeName, splitName, variantId, variantLabel, variantName, variants, variantsOf } from "@/lib/catalog";
import type { Lang, Photo, Product, Variant } from "@/lib/catalog";
import { money, readQty } from "@/lib/format";
import { isInStock, perUnit, stepOf } from "@/lib/goods";
import { useHead } from "@/lib/head";
import { tableOf } from "@/lib/tables";
import { loadTexts, textOf } from "@/lib/texts";
import { box, useLines, useQty } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { availability, inStock, priceOf, shop as shopNow, useShop } from "@/state/shop";
import { ColourDots } from "@/ui/Cells";
import { Flood } from "@/ui/Flood";
import { Back, Minus, Plus } from "@/ui/icons";
import { Strips } from "@/ui/Strips";

/** What to show first: the variant already in the box, then one from the warehouse. */
function firstVariant(p: Product, lines: Record<string, number>): Variant {
  const all = variantsOf(p);
  const top = section(p.section).top.find((id) => id.startsWith(`${p.id}|`));
  return all.find((v) => lines[v.id]) ?? (top && inStock(variants.get(top)!) ? variants.get(top)! : undefined) ?? all.find((v) => inStock(v)) ?? variants.get(top ?? "") ?? all[0];
}

const SIZE = /№\s?\d+|\d+\/\d+|\d[\d,.]*(?:[\s\u00a0]?[а-яa-z]{1,2})?[\s\u00a0]?×[\s\u00a0]?\d[\d,.]*|\d[\d,.]*[\s\u00a0]?(?:мкл|мл|мм|см|кг|м|л|г|ml|mm|sm|cm|kg|m|l|g)(?![а-яa-z²/])/i;
const UNIT = /[\s\u00a0]?(?:мкл|мл|мм|см|кг|м|л|г|ml|mm|sm|cm|kg|m|l|g|ch)(?![а-яa-z])/gi;
/** The main figure of a product in huge type: "5", "20G", "M", "7×14", "132/20". */
function figure(v: Variant, lang: Lang) {
  const text = v.size ? sizeName(v.size, lang) : productName(v.product, lang);
  if (/^\d+G$/.test(text) || (v.size && /^\D/.test(text) && text.length < 5)) return text;
  const found = /^\d+[\s\u00a0]?Ch/i.exec(text)?.[0] ?? SIZE.exec(text)?.[0] ?? "";
  return found.replace(UNIT, "").replace(/[\s\u00a0]/g, "");
}
/** Letters as big as the longest word and the whole name allow. */
function headline(text: string) {
  const longest = Math.max(...text.split(/[\s\u00a0-]+/).map((w) => w.length));
  const measure = Math.max(longest, text.length / 3.1);
  return { "--h": Math.min(10.4, 68 / measure).toFixed(2), "--hp": Math.min(25, 150 / Math.max(longest, text.length / 3.4)).toFixed(2) } as CSSProperties;
}

export function ProductPage({ p }: { p: Product }) {
  const { t, lang } = useLang();
  const shop = useShop();
  const [params, setParams] = useSearchParams();
  const [start] = useState(() => firstVariant(p, box.get()));
  const asked = variants.get(params.get("v") ?? "");
  const v = asked?.product === p ? asked : start;
  const [text, setText] = useState(() => String(stepOf(v, shopNow()) > 1 ? 50 : 1));
  const have = useQty(v.id);

  const s = section(p.section);
  const { bg, ink } = paint(v);
  const scene = p.id >= 24 && p.id <= 26 ? SCENES[v.size!.key] : undefined;
  const back = scene?.color ?? bg;
  const front = scene?.ink ?? ink;
  const { brand, kind } = splitName(p, lang);
  const label = variantLabel(v, lang);
  const price = priceOf(v, shop);
  const qty = readQty(text);
  const step = stepOf(v, shop);
  const state = availability(v, shop);
  const there = inStock(v, shop);
  const { list: photos, other } = picturesOf(v);
  const note = other && t.product.otherPhoto(sizeName(other, lang));
  const button = front === LIGHT ? "white" : "dark";

  const [title, description] = t.meta.product(variantName(v, lang), money(price, lang));
  useHead({ title, description, image: photos[0] && photoUrl(photos[0], "l") });

  const choose = (id: string) => setParams({ v: id }, { replace: true, preventScrollReset: true });
  const put = (n: number) => setText(String(Math.max(1, Math.min(99999, n))));

  return (
    <>
      <section className="flood good" data-scene={Boolean(scene)} data-figure={figure(v, lang) !== ""} aria-label={variantName(v, lang)}>
        <Flood value={v.id} layer={(id) => <Backdrop v={variants.get(id)!} lang={lang} />} />
        <div className="code good-l" style={{ color: front }}>
          <L className="go back good-back" to={`/catalog/${s.slug}`}>
            <Back /> {t.sections[p.section].replace(/\u00ad/g, "")}
          </L>
          <h1 className="good-h1" style={headline(brand || kind)}>
            {brand || kind}
            {brand && <span className="sr">. {kind}</span>}
          </h1>
          {(brand || label) && <p className="good-sub">{[brand && kind, label].filter(Boolean).join(", ")}</p>}
          {p.sizes && p.sizes.length > 1 && <Sizes p={p} v={v} choose={choose} />}
          {p.colors && p.colors.length > 1 && <ColourDots p={p} value={v.colour!} set={(c) => choose(variantId(p, v.size?.key, c))} />}
          <div className="good-qty">
            <button className="round" type="button" aria-label={t.product.less} onClick={() => put(qty > step ? qty - step : qty - 1)}>
              <Minus width={24} height={24} />
            </button>
            <input
              className="good-n"
              type="text"
              inputMode="numeric"
              maxLength={5}
              aria-label={t.product.qty}
              value={text}
              style={{ "--w": Math.max(2, text.length) } as CSSProperties}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setText(readQty(e.target.value) ? String(readQty(e.target.value)) : "")}
              onBlur={() => !qty && put(1)}
            />
            <button className="round" type="button" aria-label={t.product.more} onClick={() => put(qty + (qty === 1 && step > 1 ? step - 1 : step))}>
              <Plus width={24} height={24} />
            </button>
          </div>
          <div className="good-minis">
            {(step > 1 ? [10, 50, 100, 500] : [1, 5, 10, 20]).map((n) => (
              <button key={n} className="mini" type="button" aria-pressed={n === qty} onClick={() => put(n)}>
                {n}
              </button>
            ))}
          </div>
          <div className="good-cta">
            {state === "off" ? (
              <span className="good-off">{t.goods_.off}</span>
            ) : (
              <button className={`pill fill good-buy ${button}`} type="button" disabled={!qty} onClick={() => box.add(v.id, qty)}>
                {t.product.buy(money(price * qty, lang))}
              </button>
            )}
            <div className="good-facts">
              {perUnit(v, lang, t, shop)}
              <br />
              {have > 0 ? (
                <L className="u" to="/basket">
                  {t.product.have(t.count(have, p.unit))}
                </L>
              ) : there <= 0 ? (
                t.goods_.toOrderLong
              ) : qty > there ? (
                t.goods_.partly(t.count(there, p.unit), String(qty - there))
              ) : (
                t.goods_.inStockN(t.count(there, p.unit))
              )}
            </div>
          </div>
        </div>
        {!scene && photos.length > 0 && <Photos key={photos[0][0]} photos={photos} alt={note ?? variantName(v, lang)} note={note} />}
      </section>

      <section className="more" data-photos={Boolean(scene)}>
        {scene && (
          <div className="more-photos" style={{ background: mix(back, "#ffffff", 0.68) }}>
            {photos.slice(0, 2).map((f, i) => (
              <div key={f[0]} className="more-card" style={{ "--r": `${i ? 4 : -5}deg` } as CSSProperties}>
                <img src={photoUrl(f, "l")} width={f[1]} height={f[2]} alt={t.product.photo(note ?? variantName(v, lang))} loading="lazy" />
                {note && !i && <span className="good-note">{note}</span>}
              </div>
            ))}
            {!photos.length && <p className="lead">{t.product.noPhoto(sizeName(v.size, lang))}</p>}
          </div>
        )}
        <div className="more-text">
          <Suspense fallback={<p className="more-about">&nbsp;</p>}>
            <Words v={v} lang={lang} />
          </Suspense>
          <Facts v={v} />
        </div>
      </section>

      <Alternatives v={v} qty={qty} />
      <Offer v={v} price={price} lang={lang} photo={other ? undefined : photos[0]} there={there} />
    </>
  );
}

function Sizes({ p, v, choose }: { p: Product; v: Variant; choose: (id: string) => void }) {
  const { t, lang } = useLang();
  const lines = useLines();
  const names = p.sizes!.map((z) => sizeName(z, lang));
  const long = names.some((n) => n.length > 7) || names.length > 8;
  return (
    <div className="discs" data-long={long} role="group" aria-label={t.goods_.size}>
      {p.sizes!.map((z, i) => {
        const id = variantId(p, z.key, v.colour);
        const look = paint(variants.get(id)!);
        const coded = look.coded && !p.colors;
        const scene = p.id >= 24 && p.id <= 26 ? SCENES[z.key] : undefined;
        return (
          <button
            key={z.key}
            className="disc"
            type="button"
            data-plain={!coded}
            data-has={Boolean(lines[id])}
            aria-pressed={v.size === z}
            onClick={() => choose(id)}
            style={coded ? { background: scene?.color ?? look.bg, color: scene?.ink ?? look.ink } : undefined}
          >
            {names[i]}
          </button>
        );
      })}
    </div>
  );
}

function Backdrop({ v, lang }: { v: Variant; lang: Lang }) {
  const p = v.product;
  const scene = p.id >= 24 && p.id <= 26 ? SCENES[v.size!.key] : undefined;
  if (scene)
    return (
      <picture className="good-bg" style={{ background: scene.color }}>
        <source media="(max-width: 760px)" srcSet={scene.tall} />
        <img src={scene.wide} alt="" />
      </picture>
    );
  const { bg, ink, coded } = paint(v);
  const big = figure(v, lang);
  return (
    <div className="good-bg" style={{ background: bg }}>
      {big ? (
        <span className="good-giant" data-long={big.length > 3} style={{ color: mix(bg, ink === LIGHT ? "#ffffff" : "#000000", ink === LIGHT ? 0.14 : 0.1), "--n": big.length } as CSSProperties}>
          {big}
        </span>
      ) : (
        !coded && <img className="good-art" src={renderWide(p.section)} alt="" />
      )}
    </div>
  );
}

function Photos({ photos, alt, note }: { photos: Photo[]; alt: string; note?: string }) {
  const { t } = useLang();
  const [at, setAt] = useState(0);
  const f = photos[at];
  const picture = <img key={f[0]} src={photoUrl(f, "l")} width={f[1]} height={f[2]} alt={t.product.photo(alt)} />;
  return (
    <div className="good-photos">
      {photos.length > 1 ? (
        <button className="good-card" type="button" aria-label={t.product.nextPhoto} onClick={() => setAt((at + 1) % photos.length)}>
          {picture}
          {note && <span className="good-note">{note}</span>}
          <span className="good-count">{`${at + 1} / ${photos.length}`}</span>
        </button>
      ) : (
        <div className="good-card">
          {picture}
          {note && <span className="good-note">{note}</span>}
        </div>
      )}
      {photos.length > 1 && (
        <div className="good-thumbs">
          {photos.map((x, i) => (
            <button key={x[0]} type="button" aria-pressed={i === at} aria-label={`${t.product.photo(alt)}, ${i + 1}`} onClick={() => setAt(i)}>
              <img src={photoUrl(x)} width={x[1]} height={x[2]} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Words({ v, lang }: { v: Variant; lang: Lang }) {
  const text = textOf(use(loadTexts(lang)), v);
  return text ? <p className="more-about">{text}</p> : null;
}

function Facts({ v }: { v: Variant }) {
  const { t, lang } = useLang();
  const shop = useShop();
  const p = v.product;
  const rows: [string, string][] = [];
  if (p.sizes) rows.push([p.sizes.length > 1 ? t.product.sizes : t.goods_.size, p.sizes.map((z) => sizeName(z, lang)).join(p.sizes.some((z) => say(z.name, lang).includes(",")) ? "; " : ", ")]);
  if (p.colors) rows.push([p.colors.length > 1 ? t.product.colours : t.goods_.colour, p.colors.map((c) => colourName(c.key, lang)).join(", ")]);
  if (v.pack) rows.push([t.product.pack, t.count(v.pack, "pcs")]);
  rows.push([t.product.price, perUnit(v, lang, t, shop)], [t.product.delivery, t.product.deliveryTime]);
  const code = v.size?.ikpu ?? p.ikpu;
  if (code) rows.push([t.product.code, code]);
  if (p.vat !== undefined) rows.push([t.product.vat, `${p.vat}%`]);
  return (
    <dl className="facts">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The same size for less money; if there is none, neighbours on the shelf. */
function Alternatives({ v, qty }: { v: Variant; qty: number }) {
  const { t, lang } = useLang();
  const shop = useShop();
  const p = v.product;
  const price = priceOf(v, shop);
  const table = tableOf(p.section);
  const column = table?.rows.flatMap((r) => Object.entries(r.cells)).find(([, x]) => x?.product === p && x.size === v.size)?.[0];
  const cheaper = !column
    ? []
    : table!.rows
        .map((r) => (r.product && r.product !== p ? r.cells[column] : undefined))
        .filter((x): x is Variant => x !== undefined && priceOf(x, shop) < price)
        .sort((a, b) => priceOf(a, shop) - priceOf(b, shop));
  if (cheaper.length) {
    const by = new Map(cheaper.map((x) => [x.product.id, price - priceOf(x, shop)]));
    return (
      <section className="rest">
        <h2 className="h2">{t.product.cheaper(sizeName(v.size, lang))}</h2>
        <Strips items={cheaper.map((x) => x.product)} meta={(x) => t.product.cheaperBy(money(by.get(x.id)! * (qty || 1), lang), t.count(qty || 1, p.unit))} />
      </section>
    );
  }
  const near = inSection(p.section)
    .filter((x) => x !== p)
    .sort((a, b) => Number(isInStock(b, shop)) - Number(isInStock(a, shop)) || Math.abs(a.id - p.id) - Math.abs(b.id - p.id))
    .slice(0, 5);
  return (
    <section className="rest">
      <h2 className="h2">{t.product.near}</h2>
      <Strips items={near} />
    </section>
  );
}

/** The price and availability for search engines. */
function Offer({ v, price, lang, photo, there }: { v: Variant; price: number; lang: Lang; photo?: Photo; there: number }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: variantName(v, lang),
    sku: v.id,
    image: photo && `https://medicare.uz${photoUrl(photo, "l")}`,
    offers: { "@type": "Offer", price, priceCurrency: "UZS", availability: `https://schema.org/${there > 0 ? "InStock" : "PreOrder"}` },
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
