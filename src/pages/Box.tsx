import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { money } from "@/lib/format";
import { useHead } from "@/lib/head";
import { box, useLines, useTotals } from "@/state/box";
import { L, useLang } from "@/state/lang";
import { useKnownOrders, useUser } from "@/state/session";
import { loadShop } from "@/state/shop";
import { CrateView } from "@/ui/CrateView";
import { Back } from "@/ui/icons";
import { openQuick } from "@/ui/quick";
import { Checkout } from "./box/Checkout";
import { Fill } from "./box/Fill";
import { Lines } from "./box/Lines";

/** The box and the order are one page: nothing to click through between them. */
export default function Box() {
  const { t, lang } = useLang();
  const { sum, left, ok, empty } = useTotals();
  const lines = useLines();
  const total = money(sum, lang);
  useHead({ title: t.head.box, hidden: true });
  useEffect(() => {
    void loadShop(true);
  }, []);

  return (
    <div className="box" data-empty={empty}>
      <div className="box-l">
        <L className="go back" to="/catalog">
          <Back /> {t.nav.catalog}
        </L>
        <h1 className="box-h1" style={{ "--n": total.length } as CSSProperties}>
          {empty ? (
            t.box.empty
          ) : (
            <>
              <span>{t.box.title}</span>
              {total}
            </>
          )}
        </h1>
        {!empty && (
          <p className="left" data-ok={ok} aria-live="polite">
            {ok ? t.box.ok : t.box.left(money(left, lang))}
          </p>
        )}
        <div className="crate-wrap box-crate">
          <CrateView />
        </div>
      </div>
      {empty ? (
        <Empty />
      ) : (
        <div className="box-r">
          <div>
            <Lines ids={Object.keys(lines)} />
            <div className="box-tools">
              <button className="text-btn" type="button" onClick={() => openQuick()}>
                {t.box.addMore}
              </button>
              <button className="text-btn grey" type="button" onClick={() => box.clear(t.undo.cleared)}>
                {t.box.clear}
              </button>
            </div>
          </div>
          {!ok && <Fill />}
          <Checkout />
        </div>
      )}
      {!empty && <Bar />}
    </div>
  );
}

function Empty() {
  const { t } = useLang();
  const user = useUser();
  const known = useKnownOrders();
  return (
    <div className="box-r box-empty">
      <p className="lead">{t.box.emptyText}</p>
      <button className="pill dark big" type="button" onClick={() => openQuick()}>
        {t.nav.quick}
      </button>
      {(user || known.length > 0) && (
        <L className="pill line big" to="/account">
          {t.box.toLast}
        </L>
      )}
      <L className="pill line big" to="/catalog">
        {t.nav.catalog}
      </L>
      <L className="pill line big" to="/catalog?stock=1">
        {t.stock.title}
      </L>
    </div>
  );
}

/** On a phone: the sum and the way to the form, until the form itself is on the screen. */
function Bar() {
  const { t, lang } = useLang();
  const { left, ok, sum } = useTotals();
  const [hidden, setHidden] = useState(false);
  const seen = useRef(new Map<Element, boolean>());
  useEffect(() => {
    const map = seen.current;
    const watch = new IntersectionObserver((entries) => {
      for (const e of entries) map.set(e.target, e.isIntersecting);
      setHidden([...map.values()].some(Boolean));
    });
    for (const el of document.querySelectorAll("#checkout, #fill")) watch.observe(el);
    return () => {
      watch.disconnect();
      map.clear();
    };
  }, [ok]);
  const go = () => document.getElementById(ok ? "checkout" : "fill")?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div className="box-bar" data-hidden={hidden}>
      <button className={ok ? "pill dark big" : "pill big box-short"} type="button" tabIndex={hidden ? -1 : 0} onClick={go}>
        {ok ? `${t.box.pay}, ${money(sum, lang)}` : t.box.short(money(left, lang))}
      </button>
    </div>
  );
}
