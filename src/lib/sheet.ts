/**
 * Lists of goods from other programs: an .xlsx, .docx or .csv file, or columns copied from
 * one. Only words and numbers are needed, so a small reader of our own is enough.
 */

export type Grid = string[][];
/** One line of a list: what is needed and how many. */
export interface TableLine {
  name: string;
  /** 0 when the list has no column with quantities */
  n: number;
  unit: string;
}
export class SheetError extends Error {
  reason: "old" | "bad" | "empty";
  constructor(reason: SheetError["reason"]) {
    super(reason);
    this.reason = reason;
  }
}

const MAX_ROWS = 3000;
const MAX_BYTES = 20_000_000;
const tidy = (text: string | null | undefined) => (text ?? "").replace(/[\s\u00a0]+/g, " ").trim();

/* ---------- .xlsx and .docx: a zip with XML inside ---------- */

const utf8 = new TextDecoder();

/** The table at the end of a zip says where each file lies. */
function unzip(bytes: Uint8Array<ArrayBuffer>) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new SheetError("bad");
  const files = new Map<string, () => Promise<string>>();
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0 && v.getUint32(at, true) === 0x02014b50; n--) {
    const packed = v.getUint16(at + 10, true) !== 0;
    const size = v.getUint32(at + 20, true);
    const nameSize = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    const name = utf8.decode(bytes.subarray(at + 46, at + 46 + nameSize)).replace(/\\/g, "/");
    files.set(name, async () => {
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = new Blob([bytes.subarray(from, from + size)]);
      const stream = packed ? data.stream().pipeThrough(new DecompressionStream("deflate-raw")) : data.stream();
      return utf8.decode(await new Response(stream).arrayBuffer());
    });
    at += 46 + nameSize + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return files;
}

const xml = (text: string) => new DOMParser().parseFromString(text, "text/xml");
const all = (node: Document | Element, name: string) => [...node.getElementsByTagNameNS("*", name)];
/** Text of a cell; the reading hints that Japanese Excel adds are left out. */
const textIn = (node: Element) =>
  all(node, "t")
    .filter((x) => x.parentElement?.localName !== "rPh")
    .map((x) => x.textContent)
    .join("");
/** "BC12" -> 54 */
const columnOf = (ref: string) => [...ref.replace(/\d+/g, "")].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
/** 7.4999999999999997 -> 7.5 */
const number = (text: string) => (/^-?\d/.test(text) && Number.isFinite(Number(text)) ? String(+Number(text).toPrecision(12)) : text);

async function readWorkbook(files: Map<string, () => Promise<string>>): Promise<Grid[]> {
  const links = new Map(all(xml(await files.get("xl/_rels/workbook.xml.rels")!()), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
  const strings = all(xml((await files.get("xl/sharedStrings.xml")?.()) ?? "<sst/>"), "si").map(textIn);
  const out: Grid[] = [];
  for (const sheet of all(xml(await files.get("xl/workbook.xml")!()), "sheet").slice(0, 12)) {
    if (/hidden/i.test(sheet.getAttribute("state") ?? "")) continue;
    const id = [...sheet.attributes].find((a) => a.localName === "id" && a.name !== "sheetId")?.value ?? "";
    const target = links.get(id) ?? "";
    const file = files.get(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    if (!file) continue;
    const grid: Grid = [];
    for (const row of all(xml(await file()), "row").slice(0, MAX_ROWS)) {
      if (row.getAttribute("hidden") === "1") continue;
      const cells: string[] = [];
      for (const c of row.children) {
        const at = c.getAttribute("r") ? columnOf(c.getAttribute("r")!) : cells.length;
        if (at > 60) break;
        const type = c.getAttribute("t");
        const value = all(c, "v")[0]?.textContent ?? "";
        cells[at] = tidy(type === "s" ? strings[Number(value)] : type === "inlineStr" ? textIn(c) : type === "e" ? "" : number(value));
      }
      grid.push(Array.from(cells, (x) => x ?? ""));
    }
    out.push(grid);
  }
  return out;
}

/** Tables of a Word document; without tables every paragraph is a line. */
async function readDocument(file: () => Promise<string>): Promise<Grid[]> {
  const doc = xml(await file());
  const words = (node: Element) => tidy(all(node, "p").map((p) => textIn(p)).join(" "));
  const tables = all(doc, "tbl").map((tbl) => all(tbl, "tr").map((tr) => all(tr, "tc").map(words)));
  return tables.length ? tables : [all(doc, "p").map((p) => [tidy(textIn(p))])];
}

/* ---------- text: .csv, copied columns, a web page called .xls ---------- */

/** Rows of a table written as text. Cells may be in quotes and hold new lines. */
export function splitTable(text: string): Grid {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 30);
  const often = (mark: string) => lines.filter((l) => l.includes(mark)).length;
  const by = often("\t") ? "\t" : often(";") * 2 > lines.length ? ";" : often(",") * 2 > lines.length ? "," : "\t";
  const out: Grid = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (quoted && c !== undefined) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) quoted = true;
    else if (c === by || c === "\n" || c === undefined) {
      out[out.length - 1].push(tidy(cell));
      cell = "";
      if (c === "\n") out.push([]);
    } else cell += c;
  }
  return out.filter((row) => row.some(Boolean)).slice(0, MAX_ROWS);
}
function decode(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Excel in Windows saves .csv like this
    return new TextDecoder("windows-1251").decode(bytes);
  }
}

/* ---------- what is where in the table ---------- */

const HEAD = {
  // these are looked for first: "Сумма заказа" is not a quantity, "Кол-во в упаковке" neither
  skip: /^№|^n$|п\s?\/\s?п|цена|стоим|сумм|summa|narx|price|cost|total|amount|итог|артик|^код|code|sku|ндс|ставк|срок|остат|налич|произв|изготов|страна|постав|дата|примеч|коммент|ссыл|фото|в\s?(?:уп|кор|пач)/i,
  name: /наимен|товар|назван|номенкл|продук|описан|позици|издел|препарат|mahsulot|tovar|nomi|item|product|name|descr/i,
  count: /кол(?:-|\.|ич|$|\s)|к-во|заявк|потреб|нужно|заказ|объем закуп|miqdor|soni|qty|quant|count/i,
  unit: /ед\.?\s?изм|единиц|^ед\.?$|birlig|birlik|unit|uom/i,
  size: /размер|характер|объ[её]м|цвет|калибр|диаметр|тип|size|colou?r|rang|lcham|hajm/i,
};
type Role = keyof typeof HEAD;
const roleOf = (cell: string) => (cell.length > 60 ? undefined : (Object.keys(HEAD) as Role[]).find((k) => HEAD[k].test(cell.toLowerCase().replace(/ё/g, "е"))));

const UNIT = /^(?:шт|штук[аи]?|уп|упак|упаковк[аи]|пач|пачк[аи]|кор|коробк[аи]|пар|пар[аы]|рул|рулон|компл|комплект|набор|фл|флакон|dona|quti|qadoq|juft|rulon|toplam|pcs?|packs?|box|pairs?|rolls?|sets?)\.?$/i;
const COUNT = /^(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d{1,6})(?:[.,]0+)?\s*([\p{L}.]*)$/u;
const letters = (cell: string) => (cell.match(/\p{L}/gu) ?? []).length;

function numbersOf(grid: Grid, col: number) {
  return grid.map((row) => {
    const m = COUNT.exec(row[col] ?? "");
    return m && (!m[2] || UNIT.test(m[2])) ? { n: parseInt(m[1].replace(/\D/g, ""), 10), unit: m[2] } : null;
  });
}
/** 1, 2, 3, 4: numbers of the rows, not of goods */
function isIndex(list: ({ n: number } | null)[]) {
  const own = list.filter((x) => x !== null).map((x) => x.n);
  return own.length > 1 && own.filter((n, i) => !i || n === own[i - 1] + 1).length > own.length * 0.8;
}

/** Finds names, sizes and quantities; the rest of the table is left out. */
export function linesOf(grid: Grid): TableLine[] {
  const width = Math.max(0, ...grid.map((r) => r.length));
  const columns = Array.from({ length: width }, (_, i) => i);

  let head = -1;
  let roles: (Role | undefined)[] = [];
  for (let i = 0; i < Math.min(grid.length, 30) && head < 0; i++) {
    const found = columns.map((c) => roleOf(grid[i][c] ?? ""));
    if (found.includes("name") && new Set(found.filter(Boolean)).size > 1) [head, roles] = [i, found];
  }
  const body = grid.slice(head + 1);
  const numbers = columns.map((c) => numbersOf(body, c));

  let name = roles.indexOf("name");
  if (name < 0) {
    const weight = columns.map((c) => body.reduce((a, r) => a + (letters(r[c] ?? "") > 3 ? letters(r[c]) : 0), 0));
    name = weight.indexOf(Math.max(...weight));
    if (!weight[name]) return [];
  }
  // the first column with quantities; without a heading, the first numbers to the right of the names
  const filled = (c: number) => numbers[c].filter((x) => x && x.n > 0).length;
  let count = columns.find((c) => roles[c] === "count" && filled(c)) ?? -1;
  if (count < 0 && !roles.includes("count")) {
    const can = columns.filter((c) => c !== name && !roles[c] && filled(c) >= Math.max(1, body.filter((r) => r[name]).length * 0.3) && !isIndex(numbers[c]));
    count = can.find((c) => c > name) ?? -1;
  }
  const unit = columns.find((c) => roles[c] === "unit" || (!roles[c] && c !== name && body.some((r) => UNIT.test(r[c] ?? "")) && body.every((r) => !r[c] || UNIT.test(r[c])))) ?? -1;
  const extra = columns.filter((c) => {
    if (c === name || c === count || c === unit) return false;
    if (head >= 0) return roles[c] === "size" && !isIndex(numbers[c]);
    // "20G" or "M" beside the name
    return body.some((r) => /^(?:\d+[.,]?\d*\s?\p{L}{1,3}|[xsmlхсмл]{1,3})$/iu.test(r[c] ?? "")) && body.every((r) => (r[c] ?? "").length < 16);
  });

  const out: TableLine[] = [];
  let last = "";
  body.forEach((row, i) => {
    const q = count < 0 ? null : numbers[count][i];
    const sizes = extra.map((c) => row[c]).filter(Boolean);
    const own = row[name] ?? "";
    // sizes under one name: the cell with the name is joined over several rows
    const title = own || (sizes.length && q ? last : "");
    if (own) last = own;
    if (letters(title) < 2 || /^(?:итого|всего|jami|total)(?:$|[^\p{L}])/iu.test(title)) return;
    if (count >= 0 && !q?.n) return;
    out.push({ name: [title, ...sizes.filter((s) => !title.toLowerCase().includes(s.toLowerCase()))].join(" "), n: q?.n ?? 0, unit: q?.unit || (unit >= 0 ? (row[unit] ?? "") : "") });
  });
  return out;
}

/** All tables of a file. Throws a SheetError that says what is wrong. */
export async function readGrids(file: File): Promise<Grid[]> {
  if (file.size > MAX_BYTES) throw new SheetError("bad");
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
      const files = unzip(bytes);
      const word = files.get("word/document.xml");
      return word ? await readDocument(word) : await readWorkbook(files);
    }
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new SheetError("old");
    const text = decode(bytes);
    if (text.includes("\u0000")) throw new SheetError("bad");
    return /<table/i.test(text)
      ? [...new DOMParser().parseFromString(text, "text/html").querySelectorAll("table")].map((x) => [...x.rows].map((r) => [...r.cells].map((c) => tidy(c.textContent))))
      : [splitTable(text)];
  } catch (e) {
    throw e instanceof SheetError ? e : new SheetError("bad");
  }
}
/** Goods from a file. A workbook may start with a cover: the sheet with most goods is the list. */
export async function readFile(file: File): Promise<TableLine[]> {
  const best = (await readGrids(file)).map(linesOf).sort((a, b) => b.length - a.length)[0];
  if (!best?.length) throw new SheetError("empty");
  return best;
}
