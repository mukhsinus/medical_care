import { useParams } from "react-router";
import { product, sectionBySlug } from "@/lib/catalog";
import NotFound from "./NotFound";
import { ProductPage } from "./shelf/ProductPage";
import { SectionPage } from "./shelf/SectionPage";

/** /catalog/gloves is a section, /catalog/26 is a product. */
export default function Shelf() {
  const { slug = "" } = useParams();
  const s = sectionBySlug(slug);
  if (s) return <SectionPage key={s.key} s={s} />;
  const p = /^\d+$/.test(slug) ? product(slug) : undefined;
  if (p) return <ProductPage key={p.id} p={p} />;
  return <NotFound />;
}
