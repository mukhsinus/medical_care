import { useHead } from "@/lib/head";
import { L, useLang } from "@/state/lang";
import { openQuick } from "@/ui/quick";

export default function NotFound() {
  const { t } = useLang();
  useHead({ title: t.missing.title, hidden: true });
  return (
    <section className="missing">
      <h1 className="h1">{t.missing.title}</h1>
      <p className="lead">{t.missing.text}</p>
      <div className="row-gap">
        <button className="pill dark" type="button" onClick={() => openQuick()}>
          {t.nav.quick}
        </button>
        <L className="pill line" to="/catalog">
          {t.nav.catalog}
        </L>
        <L className="pill line" to="/">
          {t.missing.home}
        </L>
      </div>
    </section>
  );
}
