import logo from "@/assets/design/logo.webp";
import { variantName, variants } from "@/lib/catalog";
import { fmt, money } from "@/lib/format";
import { useLines, useTotals } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { priceOf, useShop } from "@/state/shop";
import { openQuick } from "@/ui/quick";

const ROWS = 6;

/**
 * For clinics: each of the three promises is a button that does it. The PDF is an invoice
 * only when the company details are filled in, so nothing more is promised before that.
 */
export function Organisations() {
  const { t } = useLang();
  const invoice = useShop((s) => s.invoice);
  return (
    <section className="org" id="org">
      <div className="org-list">
        <h2 className="org-lead">{t.org.lead}</h2>
        <L className="org-item" to="/basket">
          <span className="org-big">{invoice ? t.org.invoice : t.org.request}</span>
          <span className="lead">{invoice ? t.org.invoiceText : t.org.requestText}</span>
        </L>
        <L className="org-item" to="/account">
          <span className="org-big">{t.org.repeat}</span>
          <span className="lead">{t.org.repeatText}</span>
        </L>
        <button className="org-item" type="button" onClick={() => openQuick("", { pick: true })}>
          <span className="org-big">{t.org.excel}</span>
          <span className="lead">{t.org.excelText}</span>
        </button>
      </div>
      <Paper />
    </section>
  );
}

/** A request form that fills itself in from the box. */
function Paper() {
  const { t, lang } = useLang();
  const shop = useShop();
  const lines = Object.entries(useLines());
  const { sum } = useTotals();
  return (
    <div className="paper">
      <div className="paper-top">
        <div>
          <div className="paper-h">{shop.invoice ? t.org.bill : t.org.paper}</div>
          <div className="paper-note">{t.org.paperNote}</div>
        </div>
        <img src={logo} alt="Medicare" loading="lazy" />
      </div>
      <div className="paper-who">{t.org.buyer}</div>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">{t.org.good}</th>
            <th scope="col">{t.org.qty}</th>
            <th scope="col">{t.org.sum}</th>
          </tr>
        </thead>
        <tbody>
          {lines.slice(-ROWS).map(([id, n]) => {
            const v = variants.get(id)!;
            return (
              <tr key={id}>
                <th scope="row">{variantName(v, lang)}</th>
                <td>
                  {fmt(n)}&nbsp;{t.unit[v.product.unit]}
                </td>
                <td>{fmt(priceOf(v, shop) * n)}</td>
              </tr>
            );
          })}
          {!lines.length && (
            <tr>
              <th scope="row">{t.org.empty}</th>
              <td />
              <td />
            </tr>
          )}
        </tbody>
      </table>
      {lines.length > ROWS && <div className="paper-note">{t.org.rest(lines.length - ROWS)}</div>}
      <div className="paper-total">
        <span>{t.org.total}</span>
        <b>{money(sum, lang)}</b>
      </div>
    </div>
  );
}
