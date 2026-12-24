/** Size tables of six sections: goods in rows, sizes in columns, a quantity in every cell. */
import { DARK, inSection, LIGHT, product, variantId, variants, variantsOf } from "./catalog";
import type { Product, SectionKey, Variant } from "./catalog";

export interface Column {
  key: string;
  /** "20G", "5", "XL" */
  label: string;
  color: string;
  ink: string;
  /** What is drawn in the head of the column and how big it is, from 0 to 1. */
  size: number;
  /** Real outer diameter in millimetres, for rings. */
  mm?: number;
}
export interface Row {
  product?: Product;
  /** What stands under each column; of goods in several colours, the first colour. */
  cells: Record<string, Variant | undefined>;
}
export interface Table {
  art: "cannula" | "syringe" | "glove" | "ring" | "tube";
  columns: Column[];
  rows: Row[];
  /** Goods of the section that are not in the table. */
  rest: Product[];
}

const C = (key: string, label: string, color: string, size = 1, ink = DARK, mm?: number): Column => ({ key, label, color, ink, size, mm });

/** Rows of one product each: its sizes find their columns through `column`. */
function byProduct(ids: number[], columns: Column[], column: (key: string) => string | undefined): Row[] {
  return ids.map((id) => {
    const p = product(id)!;
    const cells: Row["cells"] = {};
    for (const z of p.sizes!) {
      const c = column(z.key);
      if (c && !cells[c] && columns.some((x) => x.key === c)) cells[c] = variants.get(variantId(p, z.key, p.colors?.[0].key));
    }
    return { product: p, cells };
  });
}

const millilitres = (key: string) => {
  if (!/^\d+(p5)?ml(LL)?$/.test(key)) return undefined;
  const n = parseInt(key, 10);
  return String(n > 20 ? 50 : n);
};
const caps = (color: string, key: string, ink = DARK) => C(key, key, color, 1, ink);

const make: Partial<Record<SectionKey, () => Omit<Table, "rest">>> = {
  iv: () => {
    const columns = [
      C("16g", "16G", "#9aa3ad"),
      C("18g", "18G", "#2aa866"),
      C("20g", "20G", "#ff93b4"),
      C("22g", "22G", "#4b93f0"),
      C("24g", "24G", "#ffc71f"),
      C("26g", "26G", "#a184ea"),
    ];
    return { art: "cannula", columns, rows: byProduct([26, 24, 25], columns, (k) => k) };
  },
  syr: () => {
    const columns = [
      C("1", "1", "#ffd9c2", 0.4),
      C("2", "2", "#ffc29d", 0.46),
      C("3", "3", "#ffab7a", 0.52),
      C("5", "5", "#ff9558", 0.6),
      C("10", "10", "#ff7f37", 0.7),
      C("20", "20", "#ff6a13", 0.84),
      C("50", "50", "#f05a02", 1),
    ];
    return { art: "syringe", columns, rows: byProduct([4, 1, 2, 3, 5, 7], columns, millilitres) };
  },
  glove: () => {
    const columns = [C("xs", "XS", "#e3e8ff", 0.68), C("s", "S", "#cfd7ff", 0.76), C("m", "M", "#b8c4ff", 0.84), C("l", "L", "#a0b0ff", 0.92), C("xl", "XL", "#879bff", 1)];
    return { art: "glove", columns, rows: byProduct([20, 21, 22], columns, (k) => k) };
  },
  uro: () => {
    const ports: [number, string, string][] = [
      [14, "#2fb56b", DARK],
      [16, "#f58a2c", DARK],
      [18, "#d02830", LIGHT],
      [20, "#ffd12e", DARK],
      [22, "#8a55c8", LIGHT],
      [24, "#2f6fe0", LIGHT],
    ];
    const columns = ports.map(([ch, color, ink]) => C(String(ch), String(ch), color, ch / 24, ink, ch / 3));
    return { art: "ring", columns, rows: byProduct([32, 33, 31], columns, (k) => String(parseInt(k, 10))) };
  },
  air: () => {
    const columns = ["3mm", "3p5mm", "4mm", "4p5mm", "5mm", "5p5mm", "6mm", "6p5mm", "7mm", "7p5mm", "8mm", "8p5mm"].map((key, i) => {
      const mm = 3 + i / 2;
      const light = 92 - i * 2.6;
      return C(key, mm.toFixed(1).replace(".", ","), `hsl(199 ${60 + i * 2}% ${light}%)`, mm / 8.5, DARK, mm);
    });
    return { art: "ring", columns, rows: byProduct([37, 38], columns, (k) => k) };
  },
  lab: () => {
    const columns = [caps("#e4444b", "red"), caps("#5db9f2", "blue"), caps("#f8cf4e", "yellow"), caps("#9a78e0", "violet"), caps("#35ad7c", "green")];
    const cell = (id: number) => variants.get(`${id}||`);
    return {
      art: "tube",
      columns,
      rows: [{ cells: { red: cell(157), blue: cell(159), yellow: cell(160), violet: cell(161), green: cell(162) } }, { cells: { red: cell(158), green: cell(163) } }],
    };
  },
};

export function tableOf(key: SectionKey): Table | null {
  const table = make[key]?.();
  if (!table) return null;
  const used = new Set(goodsIn(table));
  return { ...table, rest: inSection(key).filter((p) => !used.has(p)) };
}
const goodsIn = (table: Pick<Table, "rows">) => table.rows.flatMap((r) => (r.product ? [r.product] : Object.values(r.cells).map((v) => v!.product)));
/** Every variant of the goods in a table, also those that have no cell of their own. */
export const variantsIn = (table: Table) => goodsIn(table).flatMap(variantsOf);
