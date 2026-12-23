import type { CSSProperties } from "react";
import { paint, photoUrl, photosOf, variantName, variants } from "@/lib/catalog";
import { fmt } from "@/lib/format";
import { perUnit } from "@/lib/goods";
import { box, useQty } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { availability, inStock, priceOf, useShop } from "@/state/shop";
import { Cross } from "@/ui/icons";
import { Stepper } from "@/ui/Qty";

export function Lines({ ids }: { ids: string[] }) {
  return (
    <ul className="box-lines">
      {ids.map((id) => (
        <Line key={id} id={id} />
      ))}
    </ul>
  );
}

function Line({ id }: { id: string }) {
  const { t, lang } = useLang();
  const shop = useShop();
  const n = useQty(id);
  const v = variants.get(id)!;
  const { bg, ink } = paint(v);
  const name = variantName(v, lang);
  const there = inStock(v, shop);
  const photo = photosOf(v)[0];
  const state = availability(v, shop);
  return (
    <li className="box-line" style={{ background: bg, color: ink, "--i": ink } as CSSProperties}>
      <span className="box-photo" aria-hidden="true">
        {photo && <img src={photoUrl(photo)} width={photo[1]} height={photo[2]} alt="" loading="lazy" />}
      </span>
      <div className="box-name">
        <h2>
          <L to={`/catalog/${v.product.id}?v=${encodeURIComponent(id)}`}>{name}</L>
        </h2>
        <p>
          {perUnit(v, lang, t, shop)}
          <span className="box-stock">
            {state === "off" ? t.goods_.off : there <= 0 ? t.goods_.toOrder : n > there ? t.goods_.partly(t.count(there, v.product.unit), String(n - there)) : ""}
          </span>
        </p>
      </div>
      <Stepper id={id} name={name} />
      <b className="box-sum">{fmt(priceOf(v, shop) * n)}</b>
      <button className="icon-btn box-x" type="button" aria-label={t.box.remove(name)} onClick={() => box.remove(id, t.undo.removed(name))}>
        <Cross width={18} height={18} />
      </button>
    </li>
  );
}
