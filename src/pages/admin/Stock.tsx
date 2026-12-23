import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent, KeyboardEvent } from "react";
import { api } from "@/lib/api";
import { paint, sections, variantName, variants } from "@/lib/catalog";
import { sayError } from "@/lib/errors";
import { fmt } from "@/lib/format";
import { plain } from "@/lib/parse";
import { readGrids, SheetError } from "@/lib/sheet";
import type { Grid } from "@/lib/sheet";
import { useLang } from "@/state/lang";
import { loadShop } from "@/state/shop";
import { Down } from "@/ui/icons";
import { Find } from "./parts";
import type { StockLine, StockPatch } from "./types";
import { useFilters, useTyped } from "./useList";

const SHOW: [string, string, (r: StockLine) => boolean][] = [
  ["", "Все", () => true],
  ["empty", "Остаток не вписан", (r) => r.quantity === null],
  ["gone", "Закончились", (r) => r.quantity === 0],
  ["price", "Своя цена", (r) => r.price !== null],
  ["off", "Сняты с продажи", (r) => !r.isAvailable],
];

/** Quantities and prices of everything in the catalog. What is typed is saved by itself. */
export function Stock() {
  const { t } = useLang();
  const f = useFilters();
  const { rows, state, change, load } = useTable();
  const [text, type] = useTyped(f.get("q"), (q) => f.set("q", q));
  const show = SHOW.find(([key]) => key === f.get("show")) ?? SHOW[0];
  const part = f.get("part");
  const q = f.get("q");
  const found = useMemo(() => {
    const words = plain(q).split(" ").filter(Boolean);
    return rows.filter((r) => (!part || r.section === part) && words.every((w) => plain(r.name).includes(w)));
  }, [rows, part, q]);
  const test = show[2];
  // a row does not run away while it is being filled in: the filter looks at what was there before
  const [kept, setKept] = useState<{ by: string; ids: Set<string> } | null>(null);
  const by = `${show[0]}|${rows.length}`;
  if (kept?.by !== by) setKept({ by, ids: new Set(rows.filter(test).map((r) => r.id)) });
  const list = found.filter((r) => kept?.ids.has(r.id));

  return (
    <>
      <div className="adm-top">
        <h1 className="cab-h">Остатки и цены</h1>
        <Find label="Название товара" value={text} set={type} />
        <div className="adm-tabs" role="group" aria-label="Показать">
          {SHOW.map(([key, name, fits]) => (
            <button key={key} className="chip" type="button" aria-pressed={show[0] === key} onClick={() => f.set("show", key)}>
              {name} <b>{found.filter(fits).length}</b>
            </button>
          ))}
          <label className="chip pull">
            <span>{part ? t.sections[part as keyof typeof t.sections].replace(/\u00ad/g, "") : "Все разделы"}</span>
            <Down />
            <select value={part} aria-label="Раздел" onChange={(e) => f.set("part", e.target.value)}>
              <option value="">Все разделы</option>
              {sections.map((s) => (
                <option key={s.key} value={s.key}>
                  {t.sections[s.key].replace(/\u00ad/g, "")}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Exchange rows={rows} change={change} />
      </div>
      <p className="stock-state" data-state={state.is} role="status">
        {state.is === "saving" && "Сохраняем…"}
        {state.is === "saved" && "Всё сохранено, магазин уже показывает новые остатки и цены"}
        {state.is === "ready" && "Впишите число: оно сохранится само. Enter переводит на строку ниже, столбец из Excel можно вставить целиком."}
        {state.is === "error" && (
          <>
            {state.text}{" "}
            <button className="text-btn" type="button" onClick={load}>
              Ещё раз
            </button>
          </>
        )}
      </p>
      <div className="stock-rows">
        <div className="stock-row stock-head" aria-hidden="true">
          <span>Товар</span>
          <span>Остаток</span>
          <span>Цена, сум</span>
          <span>Продаётся</span>
        </div>
        {list.map((r) => (
          <Line key={r.id} row={r} change={change} />
        ))}
        {rows.length > 0 && !list.length && <p className="adm-none">Ничего не нашлось</p>}
      </div>
    </>
  );
}

type State = { is: "loading" | "ready" | "saving" | "saved" } | { is: "error"; text: string };

/** The table, and the changes on their way to the server. */
function useTable() {
  const { t } = useLang();
  const [rows, setRows] = useState<StockLine[]>([]);
  const [state, setState] = useState<State>({ is: "loading" });
  const waiting = useRef(new Map<string, StockPatch>());
  const timer = useRef(0);
  const running = useRef(false);

  const flush = useCallback(async () => {
    if (running.current || !waiting.current.size) return;
    running.current = true;
    setState({ is: "saving" });
    const batch = [...waiting.current.values()];
    waiting.current.clear();
    let ok = true;
    try {
      const { problems } = await api<{ problems: { id: string; problem: string }[] }>("/api/admin/stock/bulk", { method: "PUT", body: { rows: batch } });
      const say = (p: { id: string; problem: string }) => `${variants.has(p.id) ? variantName(variants.get(p.id)!, "ru") : p.id}: ${p.problem}`;
      setState(problems.length ? { is: "error", text: `Не сохранилось. ${problems.slice(0, 5).map(say).join("; ")}` } : { is: "saved" });
      void loadShop(true);
    } catch (e) {
      ok = false;
      // the changes wait for the next try; what was typed meanwhile is newer
      for (const p of batch) waiting.current.set(p.id, { ...p, ...waiting.current.get(p.id) });
      setState({ is: "error", text: sayError(e, t) });
    }
    running.current = false;
    if (ok && waiting.current.size) void flush();
  }, [t]);

  const load = useCallback(() => {
    if (waiting.current.size) return void flush();
    api<{ rows: StockLine[] }>("/api/admin/stock/table")
      .then((r) => {
        // the names the shop shows, so a row is easy to match with its page
        setRows(r.rows.map((x) => (variants.has(x.id) ? { ...x, name: variantName(variants.get(x.id)!, "ru") } : x)));
        setState({ is: "ready" });
      })
      .catch((e) => setState({ is: "error", text: sayError(e, t) }));
  }, [flush, t]);
  useEffect(load, [load]);

  const change = useCallback(
    (patches: StockPatch[]) => {
      const by = new Map(patches.map((p) => [p.id, p]));
      setRows((all) => all.map((r) => (by.has(r.id) ? { ...r, ...by.get(r.id) } : r)));
      for (const p of patches) waiting.current.set(p.id, { ...waiting.current.get(p.id), ...p });
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 700);
    },
    [flush],
  );
  useEffect(() => {
    // leaving the page at once must not lose the last number
    const leave = (e: BeforeUnloadEvent) => {
      if (!waiting.current.size && !running.current) return;
      void flush();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("beforeunload", leave);
      clearTimeout(timer.current);
      void flush();
    };
  }, [flush]);
  return { rows, state, change, load };
}

const whole = (text: string) => (/\d/.test(text) ? Math.min(100_000_000, parseInt(text.replace(/[.,]\d{1,2}$/, "").replace(/\D/g, ""), 10)) : null);

const Line = memo(function Line({ row: r, change }: { row: StockLine; change: (patches: StockPatch[]) => void }) {
  const { t } = useLang();
  const v = variants.get(r.id);
  return (
    <div className="stock-row" data-id={r.id} data-off={!r.isAvailable} data-empty={r.quantity === null}>
      <span className="stock-name">
        <i style={{ background: v ? paint(v).bg : "#dfe3e9" }} />
        <span>
          {r.name}
          {!r.fiscal && <small>Нет кода ИКПУ: заказ с этим товаром оплачивают только по счёту</small>}
        </span>
      </span>
      <Num row={r} field="quantity" change={change} label={`Остаток: ${r.name}`} hint="не вписан" after={t.unit[r.unit]} />
      <Num row={r} field="price" change={change} label={`Цена: ${r.name}`} hint={fmt(r.catalogPrice)} />
      <label className="switch">
        <input type="checkbox" checked={r.isAvailable} aria-label={`Продаётся: ${r.name}`} onChange={(e) => change([{ id: r.id, isAvailable: e.target.checked }])} />
        <i />
      </label>
    </div>
  );
});

function Num({ row, field, change, label, hint, after }: { row: StockLine; field: "quantity" | "price"; change: (p: StockPatch[]) => void; label: string; hint: string; after?: string }) {
  const [typed, setTyped] = useState<string | null>(null);
  const value = row[field];
  /** The same column in all the rows that are seen now. */
  const column = () => [...document.querySelectorAll<HTMLInputElement>(`input[data-field="${field}"]`)];
  const patch = (id: string, text: string): StockPatch | null => {
    const n = whole(text);
    if (field === "price") return { id, price: n || null };
    return n === null ? null : { id, quantity: n };
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    const step = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = column();
    (all[all.indexOf(e.currentTarget) + step] ?? e.currentTarget).focus();
  };
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const cells = e.clipboardData.getData("text/plain").replace(/\r?\n$/, "").split(/\r?\n/);
    if (cells.length < 2) return;
    e.preventDefault();
    const rows = column().slice(column().indexOf(e.currentTarget));
    change(cells.slice(0, rows.length).flatMap((c, i) => patch(rows[i].closest<HTMLElement>("[data-id]")!.dataset.id!, c.split("\t")[0]) ?? []));
    setTyped(null);
  };
  return (
    <label className="stock-num">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        data-field={field}
        aria-label={label}
        placeholder={hint}
        value={typed ?? (value === null ? "" : fmt(value))}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          setTyped(e.target.value.replace(/[^\d\s.,]/g, ""));
          const p = patch(row.id, e.target.value);
          if (p) change([p]);
        }}
        onKeyDown={keys}
        onPaste={paste}
      />
      {after && <span>{after}</span>}
    </label>
  );
}

/* ---------- the table in Excel ---------- */

const COLUMNS = ["Код", "Раздел", "Товар", "Ед.", "Остаток", "Своя цена", "Цена по каталогу", "Продаётся"];

/** What the file changes. The code of a row says which product it is, so nothing is guessed. */
function changesOf(grids: Grid[], rows: StockLine[]) {
  const by = new Map(rows.map((r) => [r.id, r]));
  const out: StockPatch[] = [];
  let known = false;
  for (const grid of grids) {
    const head = grid.findIndex((r) => r.some((c) => /^код$/i.test(c)) && r.some((c) => /^остаток$/i.test(c)));
    if (head < 0) continue;
    const at = (name: RegExp) => grid[head].findIndex((c) => name.test(c));
    const [id, quantity, price, on] = [at(/^код$/i), at(/^остаток$/i), at(/^своя цена$/i), at(/^прода/i)];
    for (const cells of grid.slice(head + 1)) {
      const r = by.get(cells[id]);
      if (!r) continue;
      known = true;
      const p: StockPatch = { id: r.id };
      const q = whole(cells[quantity] ?? "");
      if (q !== null && q !== r.quantity) p.quantity = q;
      if (price >= 0) {
        const own = whole(cells[price] ?? "") || null;
        if (own !== r.price && !(own === r.catalogPrice && r.price === null)) p.price = own;
      }
      if (on >= 0 && /^(да|нет)$/i.test(cells[on] ?? "") && /^да$/i.test(cells[on]) !== r.isAvailable) p.isAvailable = !r.isAvailable;
      if (Object.keys(p).length > 1) out.push(p);
    }
  }
  return known ? out : null;
}

function Exchange({ rows, change }: { rows: StockLine[]; change: (p: StockPatch[]) => void }) {
  const { t } = useLang();
  const input = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<StockPatch[] | null>(null);
  const [note, setNote] = useState("");
  const save = () => {
    const cell = (x: string | number) => (/[;"\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
    const lines = rows.map((r) => [r.id, t.sections[r.section].replace(/\u00ad/g, ""), r.name, t.unit[r.unit], r.quantity ?? "", r.price ?? "", r.catalogPrice, r.isAvailable ? "да" : "нет"]);
    const url = URL.createObjectURL(new Blob(["\ufeff", [COLUMNS, ...lines].map((l) => l.map(cell).join(";")).join("\r\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `medicare-ostatki-${new Date().toISOString().slice(0, 10)}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const read = async (file: File | undefined) => {
    if (!file) return;
    setFound(null);
    setNote("");
    try {
      const changes = changesOf(await readGrids(file), rows);
      if (!changes) setNote("В файле нет столбцов «Код» и «Остаток». Скачайте таблицу отсюда, впишите числа и загрузите её обратно.");
      else if (!changes.length) setNote("В файле всё так же, как на сайте.");
      else setFound(changes);
    } catch (e) {
      setNote(e instanceof SheetError && e.reason === "old" ? t.list.oldFile : "Этот файл прочитать не получилось. Сохраните его как .xlsx или .csv.");
    }
  };
  return (
    <div className="stock-file">
      <button className="pill line small" type="button" disabled={!rows.length} onClick={save}>
        Скачать для Excel
      </button>
      <button className="pill line small" type="button" disabled={!rows.length} onClick={() => input.current?.click()}>
        Загрузить из Excel
      </button>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.xlsm,.csv,.txt,.xls"
        hidden
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {found && (
        <p className="note">
          Изменений в файле: {found.length}.{" "}
          <button
            className="text-btn"
            type="button"
            onClick={() => {
              change(found);
              setFound(null);
            }}
          >
            Сохранить
          </button>{" "}
          <button className="text-btn" type="button" onClick={() => setFound(null)}>
            Не надо
          </button>
        </p>
      )}
      {note && <p className="note">{note}</p>}
    </div>
  );
}
