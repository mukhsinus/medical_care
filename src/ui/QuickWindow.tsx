import { useDeferredValue, useMemo, useRef, useState } from "react";
import type { ClipboardEvent, CSSProperties, DragEvent } from "react";
import { useNavigate } from "react-router";
import { paint, productName, variantId, variantLabel, variants, variantsOf } from "@/lib/catalog";
import { fmt, money, readQty } from "@/lib/format";
import { readLine, readOrder } from "@/lib/parse";
import type { OrderLine } from "@/lib/parse";
import { linesOf, readFile, SheetError, splitTable } from "@/lib/sheet";
import type { TableLine } from "@/lib/sheet";
import { box } from "@/state/box";
import { useLang } from "@/state/lang";
import { inStock, priceOf, shop as shopNow, useShop } from "@/state/shop";
import { calmMotion } from "./CrateView";
import { Cross, Down, File as Paper } from "./icons";
import { closeQuick } from "./quick";
import { Window } from "./Window";
import "@/styles/quick.css";

const MAX_LINES = 400;
const TYPES = ".xlsx,.xlsm,.docx,.csv,.txt,.tsv,.xls";

/** Lines that came from a table: their names and quantities are known exactly. */
type Known = Record<string, TableLine>;
interface List {
  text: string;
  known: Known;
}
interface Choice {
  id?: string;
  n?: number;
  off?: boolean;
}

const written = (l: TableLine) => (l.n ? `${l.name} — ${l.n}${l.unit ? ` ${l.unit}` : ""}` : l.name);
function join(list: List, rows: TableLine[]): List {
  const known = { ...list.known };
  for (const r of rows) known[written(r)] = r;
  return { text: [list.text.trim(), ...rows.map(written)].filter(Boolean).join("\n"), known };
}
/** Copied columns become lines; plain text stays as it is. */
const fromText = (text: string, list: List = { text: "", known: {} }): List | null => {
  const rows = text.includes("\t") ? linesOf(splitTable(text)) : [];
  return rows.length ? join(list, rows) : null;
};

/* Reading is not instant for a long list, so a line is read once. */
const done = new Map<string, OrderLine[]>();
let doneFor: unknown;
function read({ text, known }: List, items: ReturnType<typeof shopNow>["items"]) {
  if (doneFor !== items) {
    done.clear();
    doneFor = items;
  }
  const prefer = (id: string) => (items[id]?.off ? 0 : (items[id]?.q ?? 0)) > 0;
  const seen = new Map<string, number>();
  const out: { key: string; line: OrderLine }[] = [];
  for (const row of text.split("\n")) {
    const own = row.trim();
    if (!own) continue;
    let lines = done.get(own);
    if (!lines) {
      const k = known[own];
      done.set(own, (lines = k ? [readLine(k.name, k, prefer)] : readOrder(own, prefer)));
    }
    for (const line of lines) {
      const n = (seen.get(line.raw) ?? 0) + 1;
      seen.set(line.raw, n);
      if (line.raw.length > 1 && out.length < MAX_LINES) out.push({ key: `${line.raw}#${n}`, line });
    }
  }
  return out;
}

/** An order by a list: typed, copied from a table or taken from a file. */
export default function QuickWindow({ text: given, pick }: { text: string; pick?: boolean }) {
  const { t, lang, to } = useLang();
  const shop = useShop();
  const go = useNavigate();
  const file = useRef<HTMLInputElement>(null);
  const timer = useRef(0);
  const [list, setList] = useState<List>(() => fromText(given) ?? { text: given.includes("\n") ? given : readOrder(given).map((l) => l.raw).join("\n"), known: {} });
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [trouble, setTrouble] = useState<SheetError["reason"] | "">("");
  const [over, setOver] = useState(false);
  const calm = useDeferredValue(list);
  const lines = useMemo(() => read(calm, shop.items), [calm, shop.items]);

  const rows = lines.map(({ key, line }) => {
    const c = choices[key] ?? {};
    const id = c.id ?? (line.sure ? line.guesses[0].id : undefined);
    const v = id ? variants.get(id) : undefined;
    const guess = line.guesses.find((g) => g.product === v?.product);
    // the pack may depend on the size: another size, another number of packs
    const n = c.n ?? (guess?.pieces && v?.pack ? Math.ceil(guess.pieces / v.pack) : guess?.quantity) ?? 1;
    return { key, line, v, n, off: c.off ?? false, open: !c.id && Boolean(guess?.sizeOpen) };
  });
  const ready = rows.filter((r) => r.v && !r.off && r.n > 0);
  const sum = ready.reduce((a, r) => a + priceOf(r.v!, shop) * r.n, 0);

  const choose = (key: string, c: Choice) => setChoices((all) => ({ ...all, [key]: { ...all[key], ...c } }));
  const change = (next: List) => {
    clearTimeout(timer.current);
    setTrouble("");
    setList(next);
  };
  const take = async (f: File | undefined) => {
    if (!f) return;
    try {
      const found = await readFile(f);
      setTrouble("");
      setList((now) => join(now, found));
    } catch (e) {
      setTrouble(e instanceof SheetError ? e.reason : "bad");
    }
  };
  const paste = (e: ClipboardEvent) => {
    const f = e.clipboardData.files[0];
    const text = e.clipboardData.getData("text/plain");
    const next = f && !text ? null : fromText(text, list);
    if (f && !text) void take(f);
    else if (next) change(next);
    else if ((e.target as HTMLElement).matches("textarea, input")) return;
    else change({ ...list, text: [list.text.trim(), text.trim()].filter(Boolean).join("\n") });
    e.preventDefault();
  };
  const play = (value: string) => {
    clearTimeout(timer.current);
    const text = value.replace(/,\s+/g, "\n");
    if (calmMotion()) return change({ text, known: {} });
    let i = 0;
    const next = () => {
      setList({ text: text.slice(0, ++i), known: {} });
      if (i < text.length) timer.current = window.setTimeout(next, 28);
    };
    next();
  };
  const addAll = () => {
    if (!ready.length) return;
    const all: Record<string, number> = {};
    for (const r of ready) all[r.v!.id] = (all[r.v!.id] ?? 0) + r.n;
    box.addAll(all, t.undo.added(t.lines(ready.length)));
    closeQuick();
    void go(to("/basket"));
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files[0]);
  };

  const count = list.text.split("\n").length;
  return (
    <Window className="quick" label={t.list.title} close={closeQuick}>
      <div
        className="quick-in"
        data-over={over}
        onPaste={paste}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
        onDrop={drop}
        onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && addAll()}
      >
        <div className="quick-write">
          <h2 className="login-title">{t.list.title}</h2>
          <p className="quick-text">{t.list.text}</p>
          <textarea
            className="quick-area"
            data-size={count < 5 && list.text.length < 130 ? "l" : count < 12 ? "m" : "s"}
            aria-label={t.list.title}
            placeholder={t.list.placeholder}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            value={list.text}
            onChange={(e) => change({ ...list, text: e.target.value })}
          />
          <div className="quick-tools">
            <button className={`pill small ${pick && !list.text ? "dark" : "line"}`} type="button" onClick={() => file.current?.click()}>
              <Paper /> {t.list.file}
            </button>
            {list.text && (
              <button className="text-btn" type="button" onClick={() => change({ text: "", known: {} })}>
                {t.ask.clear}
              </button>
            )}
          </div>
          <input
            ref={file}
            type="file"
            accept={TYPES}
            tabIndex={-1}
            hidden
            onChange={(e) => {
              void take(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {trouble && (
            <p className="note bad" role="alert">
              {{ old: t.list.oldFile, bad: t.list.badFile, empty: t.list.emptyFile }[trouble]}
            </p>
          )}
        </div>

        {rows.length ? (
          <div className="quick-found">
            <p className="quick-count" role="status">
              {t.list.result(rows.filter((r) => r.v).length, rows.length)}
            </p>
            <ul className="quick-rows">
              {rows.map(({ key, ...r }) => (
                <Row key={key} {...r} set={(c) => choose(key, c)} />
              ))}
            </ul>
            <div className="quick-foot">
              <button className="pill dark big" type="button" aria-disabled={!ready.length} onClick={addAll}>
                {ready.length ? t.list.add(ready.length, money(sum, lang)) : t.list.nothing}
              </button>
            </div>
          </div>
        ) : (
          <div className="quick-empty">
            <p className="peek-h">{t.list.like}</p>
            <div className="quick-chips">
              {t.ask.examples.map((s) => (
                <button key={s} className="pill white" type="button" onClick={() => play(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {over && <div className="quick-drop">{t.list.drop}</div>}
      </div>
    </Window>
  );
}

/** What the shop has understood from one line. Everything can be corrected right here. */
function Row({ line, v, n, off, open, set }: { line: OrderLine; v?: ReturnType<typeof variants.get>; n: number; off: boolean; open: boolean; set: (c: Choice) => void }) {
  const { t, lang } = useLang();
  const shop = useShop();
  const [typed, setTyped] = useState<string | null>(null);
  const others = line.guesses.filter((g) => g.product !== v?.product);
  const swap = others.length > 0 && (
    <label className="pull">
      <span>{v ? t.list.other : t.list.similar}</span>
      <Down />
      <select value="" onChange={(e) => set({ id: e.target.value, n: undefined })}>
        <option value="" disabled>
          {v ? t.list.other : t.list.similar}
        </option>
        {others.map((g) => (
          <option key={g.product.id} value={g.id}>
            {productName(g.product, lang)}
          </option>
        ))}
      </select>
    </label>
  );
  if (!v || off)
    return (
      <li className="qrow" data-none="true" data-off={off}>
        <div className="qrow-main">
          <b className="qrow-name">{line.raw}</b>
          <small>{off ? t.list.skipped : <>{t.list.unknown} {swap}</>}</small>
        </div>
        {off ? (
          <button className="text-btn" type="button" onClick={() => set({ off: false })}>
            {t.undo.back}
          </button>
        ) : (
          <a className="go u" href="https://t.me/medicareuz" target="_blank" rel="noreferrer">
            {t.ask.telegram}
          </a>
        )}
      </li>
    );
  const { bg, ink } = paint(v);
  const p = v.product;
  const all = variantsOf(p);
  const label = variantLabel(v, lang);
  const there = inStock(v, shop);
  return (
    <li className="qrow" style={{ "--c": bg, "--i": ink } as CSSProperties}>
      <div className="qrow-main">
        <b className="qrow-name">
          {productName(p, lang)}
          {all.length > 1 ? (
            <>
              {", "}
              <label className="pull" data-ask={open}>
                <span>{open ? `${t.list.choose} ${label}` : label}</span>
                <Down />
                <select value={v.id} onChange={(e) => set({ id: e.target.value })}>
                  {all.map((x) => (
                    <option key={x.id} value={variantId(p, x.size?.key, x.colour)}>
                      {variantLabel(x, lang)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            label && `, ${label}`
          )}
        </b>
        <small>
          <q>{line.raw}</q>
          {there <= 0 && <span>{t.goods_.toOrder}</span>}
          {swap}
        </small>
      </div>
      <label className="qrow-n">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          aria-label={t.goods_.qty(productName(p, lang))}
          value={typed ?? String(n)}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => setTyped(null)}
          onChange={(e) => {
            const next = readQty(e.target.value);
            setTyped(next ? String(next) : "");
            set({ n: next });
          }}
        />
        <span>{t.unit[p.unit]}</span>
      </label>
      <b className="qrow-sum">{fmt(priceOf(v, shop) * n)}</b>
      <button className="icon-btn" type="button" aria-label={`${t.list.skip}: ${line.raw}`} onClick={() => set({ off: true })}>
        <Cross width={18} height={18} />
      </button>
    </li>
  );
}
