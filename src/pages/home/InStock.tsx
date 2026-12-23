import { products, section, variantsOf } from "@/lib/catalog";
import type { Product } from "@/lib/catalog";
import { isInStock } from "@/lib/goods";
import { L, useLang } from "@/state/lang";
import { inStock, priceOf, useShop } from "@/state/shop";
import type { shop as shopNow } from "@/state/shop";
import { Arrow } from "@/ui/icons";
import { Strips } from "@/ui/Strips";

const SHOWN = 9;

/** What lies in the warehouse in the greatest value goes first; featured goods before the rest. */
export function stocked(shop: ReturnType<typeof shopNow>): Product[] {
  const value = (p: Product) => variantsOf(p).reduce((a, v) => a + inStock(v, shop) * priceOf(v, shop), 0);
  const featured = (p: Product) => section(p.section).top.some((id) => id.startsWith(`${p.id}|`));
  return products
    .filter((p) => isInStock(p, shop))
    .map((p) => ({ p, rank: value(p) * (featured(p) ? 1000 : 1) }))
    .sort((a, b) => b.rank - a.rank)
    .map((x) => x.p);
}

export function InStock() {
  const { t } = useLang();
  const items = stocked(useShop());
  if (!items.length) return null;
  return (
    <section className="stock" id="stock">
      <div className="stock-top">
        <h2 className="h2">{t.stock.title}</h2>
        <p className="lead">{t.stock.text}</p>
      </div>
      <Strips items={items.slice(0, SHOWN)} first={0} />
      {items.length > SHOWN && (
        <div className="stock-more">
          <L className="pill line" to="/catalog?stock=1">
            {t.stock.more} <Arrow />
          </L>
        </div>
      )}
    </section>
  );
}
