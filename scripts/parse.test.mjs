/** Orders the way clinics really write them. Run with: npm run check */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "vite";

let vite, parse, sheet, format;
before(async () => {
  vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
  parse = await vite.ssrLoadModule("/src/lib/parse.ts");
  sheet = await vite.ssrLoadModule("/src/lib/sheet.ts");
  format = await vite.ssrLoadModule("/src/lib/format.ts");
});
after(() => vite.close());

const short = (line) => (line.guesses[0] ? `${line.guesses[0].id} x${line.guesses[0].quantity}${line.guesses[0].sizeOpen ? " ?" : ""}` : "none");

/** [what was typed, what the shop must understand: ids that are right, quantity, is the size still open] */
const LINES = [
  ["катетер 20G 50 шт", ["24|20g|", "26|20g|", "25|20g|"], 50],
  ["Катетер внутривенный KD-FIX 22G - 100", ["26|22g|"], 100],
  ["канюля 18g 30шт", ["24|18g|", "26|18g|"], 30],
  ["перчатки M 10 коробок", ["20|m|blue", "20|m|white", "21|m|black", "21|m|blue"], 10],
  ["перчатки нитриловые синие размер М 10 уп", ["20|m|blue", "21|m|blue"], 10],
  ["перчатки чёрные L 5 уп", ["21|l|black", "20|l|black"], 5],
  ["перчатки стерильные 7.5 50 пар", ["23|7p5|"], 50],
  ["бинты 100", ["58||", "56|5m10cm|", "57|5m10cm|", "60|5m10cm|", "61|5m10cm|"], 100],
  ["бинт 7 м × 14 см 200", ["58||", "59||"], 200],
  ["салфетки 20", ["71|16x14|", "72|45b29|", "151||white", "155||"], 20],
  ["спиртовые салфетки 3 уп", ["155||"], 3],
  ["пробирки с гелем 2 уп.", ["160||"], 2],
  ["пробирка ЭДТА 5 уп", ["161||"], 5],
  ["пробирки красные 3", ["157||"], 3],
  ["шприц 5 мл 1000 шт", ["4|5ml|", "1|5ml|", "2|5ml|", "3|5ml|", "5|5ml|"], 1000],
  ["шприцы 2,5 мл 500", ["4|2p5ml|", "7|2p5ml|"], 500],
  ["шприц 10 кубов 200", ["4|10ml|", "1|10ml|", "2|10ml|", "3|10ml|", "5|10ml|"], 200],
  ["инсулиновый шприц 100", ["8|1ml12mm|", "9||", "10||"], 100],
  ["скальпель №15 20 шт", ["48|15|"], 20],
  ["скальпель 15 100 шт", ["48|15|"], 100],
  ["лезвия 11 100", ["47|11|"], 100],
  ["катетер фолея 16 fr 20", ["32|16chfr|", "33|16chfr|", "31|16chfr|"], 20],
  ["фолей 18 10 шт", ["32|18chfr|", "33|18chfr|", "31|18chfr|"], 10],
  ["тонометр 1", ["178||", "179||"], 1],
  ["градусник 5 штук", ["181||"], 5],
  ["крафт пакеты 90х260 3 уп", ["134|90b260|"], 3],
  ["индикатор 132/20 1 уп", ["110||", "109||", "113||", "119||"], 1],
  ["вата 100 г 20", ["64|100gr|", "65|100gr|", "67|100gr|"], 20],
  ["капельница 200 шт", ["16||", "14||", "15||", "19||"], 200],
  ["бабочка 23G 100", ["27|23g|"], 100],
  ["эндотрахеальная трубка 7,5 10 шт", ["37|7p5mm|", "38|7p5mm|"], 10],
  ["септодез 5", ["97||"], 5],
  ["фонендоскоп", ["180||"], 1],
  ["маски 500 шт", ["182|box50|white", "185||", "186||"], 10],
  ["бахилы 1000", ["73||"], 1000],
  // typos
  ["перчатьки M 3 уп", ["20|m|blue", "20|m|white", "21|m|black", "21|m|blue"], 3],
  ["катетр 22g 10", ["24|22g|", "26|22g|", "25|22g|"], 10],
  // Uzbek
  ["qo'lqop M 10 quti", ["20|m|blue", "20|m|white", "21|m|black", "21|m|blue"], 10],
  ["kateter 20G 50 dona", ["24|20g|", "26|20g|", "25|20g|"], 50],
  ["shprits 5 ml 500 ta", ["4|5ml|", "1|5ml|", "2|5ml|", "3|5ml|", "5|5ml|"], 500],
  ["bint 100 dona", ["58||", "56|5m10cm|", "57|5m10cm|", "60|5m10cm|", "61|5m10cm|"], 100],
  ["shprits 2.5 ml 1000 dona", ["4|2p5ml|", "7|2p5ml|"], 1000],
  ["insulin shpritsi 100", ["8|1ml12mm|", "9||", "10||"], 100],
  ["Foley kateteri 16 20 dona", ["32|16chfr|", "33|16chfr|", "31|16chfr|"], 20],
  ["spirtli salfetka 3 qadoq", ["155||"], 3],
  ["EDTA probirka 5 qadoq", ["161||"], 5],
  ["paxta 100 g 20", ["64|100gr|", "65|100gr|", "67|100gr|"], 20],
  ["skalpel 15 20 dona", ["48|15|"], 20],
  ["niqob 10 quti", ["182|box50|white", "185||", "186||"], 10],
  ["qo‘lqop L qora 5 qadoq", ["21|l|black", "20|l|black"], 5],
  ["kapalak kateter 23G 100", ["27|23g|"], 100],
  ["termometr 5", ["181||"], 5],
  ["tonometr 1", ["178||", "179||"], 1],
  ["steril bo'lmagan bint 7 m x 14 sm 50", ["58||"], 50],
  // English
  ["nitrile gloves M 10 boxes", ["20|m|blue", "20|m|white", "21|m|black", "21|m|blue"], 10],
  ["iv cannula 22G 100 pcs", ["24|22g|", "26|22g|", "25|22g|"], 100],
  ["syringe 5 ml 1000 pcs", ["4|5ml|", "1|5ml|", "2|5ml|", "3|5ml|", "5|5ml|"], 1000],
  ["insulin syringes 100", ["8|1ml12mm|", "9||", "10||"], 100],
  ["foley catheter 16 fr 20", ["32|16chfr|", "33|16chfr|", "31|16chfr|"], 20],
  ["alcohol wipes 3 packs", ["155||"], 3],
  ["EDTA tubes 5 packs", ["161||"], 5],
  ["scalpel 15 20 pcs", ["48|15|"], 20],
  ["face masks 10 boxes", ["182|box50|white", "185||", "186||"], 10],
  ["shoe covers 1000", ["73||"], 1000],
  ["cotton wool 100 g 20", ["64|100gr|", "65|100gr|", "67|100gr|"], 20],
  ["stethoscope", ["180||"], 1],
  ["sterile woven bandage 7 m x 14 cm 50", ["59||", "62||"], 50],
  ["non-sterile woven bandage 7 m x 14 cm 50", ["58||"], 50],
  ["blood pressure monitor 2", ["178||", "179||"], 2],
  ["шприц 5 мл 1 000 шт", ["4|5ml|", "1|5ml|", "2|5ml|", "3|5ml|", "5|5ml|"], 1000],
  ["бинты 2 500 шт", ["58||", "56|5m10cm|", "57|5m10cm|", "60|5m10cm|", "61|5m10cm|"], 2500],
  ["Контейнер для острых отходов 3 л 40 шт", ["107|3l|"], 40],
  ["КБУ 1л - 10", ["107|1l|"], 10],
  ["лента ЭКГ 80 мм 20 рул", ["147|80b20|"], 20],
  ["Халат стерильный 35 г/м2 50", ["90||", "92|35g|"], 50],
  ["простынь в рулоне белая 2 рул", ["148||white"], 2],
  ["Шпатель Эйра 200", ["42||"], 200],
  ["зеркало Куско M 100", ["44|m|", "45|m|"], 100],
  ["слюноотсосы 5 уп", ["85||"], 5],
  ["пластырь 2,5 х 500 см 20 шт", ["53|2p5|"], 20],
  ["холодная сварка", [undefined], 1],
  ["спиртовые салфетки 300 шт", ["155||"], 3],
  ["маска медицинская 3-х слойная 20 уп", ["182|box50|white", "185||", "186||"], 20],
  ["Шприц одноразовый 3-х компонентный 5,0 мл с иглой 22G - 2000 шт", ["4|5ml|", "1|5ml|", "2|5ml|", "3|5ml|", "5|5ml|"], 2000],
  ["простыня одноразовая 200х80 100 шт", ["148||white", "149||white", "150||", "95||"], 100],
  ["пакеты для стерилизации 135/280 3", ["134|135b280|"], 3],
  ["набор гинекологический L 40", ["46|l|"], 40],
  ["шприц 10 мл без иглы 100 шт", ["1|10mlwtoutneedle|"], 100],
  ["шприц жане 50 мл катетерный наконечник 5", ["11|50mlWC|"], 5],
  ["контейнер для мочи 60 мл с ложкой 200", ["173|60mlwths|"], 200],
  ["хлорка 5", ["96||"], 5],
  ["marlya 5", ["68|3b90|", "69|3b90|", "70|5b90|"], 5],
  ["perchatki M 4 up", ["20|m|blue", "21|m|black", "21|m|blue"], 4],
  ["қўлқоп M 10 дона", ["20|m|blue", "21|m|black", "21|m|blue"], 10],
  ["шприц 5 мл", ["4|5ml|", "1|5ml|"], 1],
  ["50 шт катетер 24G", ["24|24g|", "26|24g|"], 50],
];

test("the examples on the pages are understood, and the same way in every language", async () => {
  const seen = {};
  for (const lang of ["ru", "uz", "en"]) {
    const { default: t } = await vite.ssrLoadModule(`/src/locales/${lang}.ts`);
    const texts = [...t.ask.examples, t.steps.demoLine, t.list.placeholder];
    // sizes are named only where the example names them
    seen[lang] = texts.map((text) => parse.readOrder(text).map((l) => `${l.guesses[0]?.product.name.ru} ${l.guesses[0]?.sizeOpen ? "?" : (l.guesses[0]?.id.split("|")[1] ?? "")} x${l.guesses[0]?.quantity}`));
  }
  assert.equal(seen.ru.flat().length, 9);
  assert.deepEqual(seen.uz, seen.ru);
  assert.deepEqual(seen.en, seen.ru);
});

test("order lines", () => {
  const wrong = [];
  for (const [text, ids, n] of LINES) {
    const line = parse.readLine(text);
    if (!ids.includes(line.guesses[0]?.id) || (line.guesses[0]?.quantity ?? 1) !== n) wrong.push(`${text}\n     got  ${short(line)}   next ${line.guesses.slice(1, 4).map((g) => g.id).join("  ")}\n     want ${ids.join(" or ")} x${n}`);
  }
  assert.equal(wrong.length, 0, `\n${wrong.join("\n")}`);
});

test("a size that was not named is asked for", () => {
  for (const text of ["катетер внутривенный 50 шт", "перчатки 10 уп", "шприцы 1000 шт", "лезвия 100 шт"]) assert.equal(parse.readLine(text).guesses[0]?.sizeOpen, true, text);
  for (const text of ["катетер 20G 50 шт", "перчатки M 10 уп", "бинт тканый 7 м × 14 см 5 шт"]) assert.equal(parse.readLine(text).guesses[0]?.sizeOpen, false, text);
});

test("several goods in one phrase", () => {
  const read = (text) => parse.readOrder(text).map(short);
  assert.equal(read("катетер 20G 50 шт, перчатки M 10 коробок").length, 2);
  assert.equal(read("бинты 100, салфетки 20").length, 2);
  assert.equal(read("шприц 2,5 мл 100 шт и бинты 20").length, 2);
  assert.equal(read("1. Шприц 5 мл 100 шт\n2. Перчатки M 5 уп\n3) Вата 100 г 10").length, 3);
  assert.equal(read("шприц 2,5 мл").length, 1);
  assert.deepEqual(read("Перчатки смотровые нитриловые, неопудренные, р-р M, 20 уп"), ["20|m|blue x20"]);
  assert.equal(read("бинты 20, пицца 3 шт").length, 2);
});

test("unknown words are not turned into goods", () => {
  for (const text of ["пицца 2 шт", "холодильник", "кофе в зёрнах 3 кг", "абв", "qwerty 5"]) assert.equal(parse.readLine(text).guesses.length, 0, `${text}: ${short(parse.readLine(text))}`);
});

test("catalog search finds every form of a word", () => {
  const ids = (q) => parse.findProducts(q).map((p) => p.id);
  assert.ok(ids("бинт").length >= 8);
  assert.deepEqual(new Set(ids("бинты")), new Set(ids("бинт")));
  assert.ok(ids("шприц 5 мл").includes(4));
  assert.ok(ids("тонометр").includes(178));
  assert.ok(ids("132/20").length >= 6);
  assert.equal(ids("холодильник").length, 0);
  // searches that found nothing on the old site
  assert.ok(ids("градусник").length >= 1);
  for (const q of ["маска 3 слойная", "маски медицинские трёхслойные", "маска 3-х слойная", "mask 3 ply", "3 qavatli niqob"]) assert.ok(ids(q).filter((id) => id >= 182 && id <= 186).length >= 3, q);
  assert.ok(ids("перчатки м").includes(20));
  assert.deepEqual(ids("one aid"), ids("own aid"));
  assert.ok(ids("own aid").length >= 3);
  assert.ok(ids("одноразовый").length >= 5, "a soft word alone still finds something");
});

/** Columns copied from a spreadsheet, the way they come from the clipboard. */
const table = (text) => sheet.linesOf(sheet.splitTable(text)).map((l) => `${l.name} = ${l.n}${l.unit ? ` ${l.unit}` : ""}`);

test("a table: names, sizes and quantities are found, the rest is left out", () => {
  assert.deepEqual(
    table("Заявка клиники\n\n№ п/п\tНаименование\tЕд. изм.\tКол-во\tЦена\tСумма\n1\tКатетер, 20G\tшт\t50\t5620\t281000\n2\tПерчатки M\tуп\t1 000\t40000\t40000000\n\tИтого\t\t\t\t40281000"),
    ["Катетер, 20G = 50 шт", "Перчатки M = 1000 уп"],
  );
  // no heading; the first numbers are the numbers of the rows
  assert.deepEqual(table("1\tбинт 7х14\t100\n2\tвата\t20\n3\tмаски\t5"), ["бинт 7х14 = 100", "вата = 20", "маски = 5"]);
  assert.deepEqual(table("катетер 22G\t50"), ["катетер 22G = 50"]);
  // one name over several sizes
  assert.deepEqual(table("Товар\tРазмер\tКоличество\nПерчатки\tS\t5\n\tM\t10"), ["Перчатки S = 5", "Перчатки M = 10"]);
  // a price list: only the rows that are filled in
  assert.deepEqual(table("Наименование\tЦена\tОстаток\tЗаказ\nБинт\t3900\t40\t\nВата\t2000\t7\t30\nМарля\t100\t1\t0"), ["Вата = 30"]);
  assert.deepEqual(table('"Бинт ""тканый"", 7 м\nх 14 см"\t12'), ['Бинт "тканый", 7 м х 14 см = 12']);
  assert.deepEqual(table("50\t100\n1\t2"), []);
});

test("a hundred pieces from a table are packs where goods are sold by the pack", () => {
  assert.equal(short(parse.readLine("Салфетки спиртовые", { n: 300, unit: "шт" })), "155|| x3");
  assert.equal(short(parse.readLine("Салфетки спиртовые", { n: 3, unit: "уп" })), "155|| x3");
});

test("a phone number in any form", () => {
  for (const text of ["901234567", "+998901234567", "998 90 123 45 67", "8 90 123-45-67", "00998901234567", "+998 998901234567"]) assert.equal(format.formatPhone(text), "+998 90 123-45-67", text);
  assert.equal(format.formatPhone("998765432"), "+998 99 876-54-32");
  assert.equal(format.formatPhone("+79161234567"), "+79161234567");
  assert.equal(format.phoneReady("90123456"), false);
  assert.equal(format.phoneReady("+998 99 876-54-32"), true);
  let typed = "";
  for (const c of "901234567") typed = format.typePhone(typed + c, typed);
  assert.equal(typed, "+998 90 123-45-67");
  assert.equal(format.typePhone("+998 90 123-45-6", typed), "+998 90 123-45-6");
});
