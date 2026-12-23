import { useParams } from "react-router";
import { unbroken } from "@/lib/format";
import { useHead } from "@/lib/head";
import { L, useLang } from "@/state/lang";
import NotFound from "./NotFound";

export default function Legal() {
  const { doc } = useParams();
  if (doc !== "privacy" && doc !== "terms") return <NotFound />;
  return <Doc doc={doc} />;
}

function Doc({ doc }: { doc: "privacy" | "terms" }) {
  const { t } = useLang();
  useHead({ title: t.legal[doc] });
  return (
    <section className="page">
      <h1 className="h1" style={unbroken(t.legal[doc])}>
        {t.legal[doc]}
      </h1>
      <nav className="cab-tabs" aria-label={t.legal[doc]}>
        {(["privacy", "terms"] as const).map((d) => (
          <L key={d} className="pill small line" to={`/legal/${d}`} aria-current={d === doc ? "page" : undefined}>
            {t.legal[d]}
          </L>
        ))}
      </nav>
      <dl className="rules">
        {t.legal[`${doc}Text`].map(([title, text]) => (
          <div key={title}>
            <dt className="h3">{title}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
