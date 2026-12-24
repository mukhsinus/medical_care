import { useMemo, useState } from "react";
import { readOrder } from "@/lib/parse";
import type { OrderLine } from "@/lib/parse";
import { useHead } from "@/lib/head";
import { useLang } from "@/state/lang";
import { inStock, useShop } from "@/state/shop";
import { variants } from "@/lib/catalog";
import { Ask } from "./home/Ask";
import { ColourIsSize } from "./home/ColourIsSize";
import { InStock } from "./home/InStock";
import { MinimumBox } from "./home/MinimumBox";
import { Organisations } from "./home/Organisations";
import { Steps } from "./home/Steps";
import { Wall } from "./home/Wall";

export default function Home() {
  const { t } = useLang();
  const shop = useShop();
  const [text, setText] = useState("");
  const lines = useMemo<OrderLine[]>(() => (text.trim() ? readOrder(text, (id) => inStock(variants.get(id)!, shop) > 0) : []), [text, shop]);
  useHead({ title: t.meta.home[0], description: t.meta.home[1] });
  return (
    <>
      <Ask text={text} setText={setText} lines={lines} />
      <Wall lines={lines} />
      <Steps />
      <ColourIsSize />
      <InStock />
      <MinimumBox />
      <Organisations />
    </>
  );
}
