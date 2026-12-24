/**
 * Reads an order the way people write it: "катетер 20G 50 шт, перчатки M синие 10 уп",
 * "igna 23G 200 dona", or rows copied from a spreadsheet. Works in Russian, Uzbek and
 * English, forgives endings and typos.
 */
import { colourNames, LANGS, products, say, sections, variantId, variants, variantsOf } from "./catalog";
import type { Product, SectionKey, Size } from "./catalog";

export interface Guess {
  product: Product;
  /** The size and colour that were named or are usual for this product. */
  id: string;
  /** The size was not named or the product does not have it. */
  sizeOpen: boolean;
  score: number;
  quantity: number;
  /** Asked for by the piece, but sold by the pack: 500 pieces are 5 packs. */
  pieces?: number;
}
export interface OrderLine {
  raw: string;
  /** The quantity was written, not assumed. */
  counted: boolean;
  /** The first guess is good enough to go into the box without asking. */
  sure: boolean;
  guesses: Guess[];
}

/* ---------- letters and words ---------- */

const UZ_LATIN: Record<string, string> = {
  қ: "q", ғ: "g", ҳ: "h", ў: "o", а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", ъ: "", ь: "", э: "e", ю: "yu", я: "ya",
};
const RU_FROM_LATIN: [RegExp, string][] = (
  [["shch", "щ"], ["sch", "щ"], ["sh", "ш"], ["ch", "ч"], ["zh", "ж"], ["kh", "х"], ["ts", "ц"], ["ya", "я"], ["ja", "я"], ["yu", "ю"], ["yo", "е"], ["ye", "е"]] as [string, string][]
)
  .concat("aаbбvвgгdдeеzзiиyйkкlлmмnнoоpпrрsсtтuуfфhхxхcцjжqкwв".match(/../gu)!.map((x) => [x[0], x[1]] as [string, string]))
  .map(([a, b]) => [new RegExp(a, "g"), b]);
/** "қўлқоп" -> "qolqop", the way the Uzbek names in the catalog are written */
const toLatin = (word: string) => word.replace(/[а-яқғҳў]/g, (c) => UZ_LATIN[c] ?? c);
/** "marlya" -> "марля" */
const toRussian = (word: string) => RU_FROM_LATIN.reduce((w, [re, c]) => w.replace(re, c), word);

export function plain(text: string) {
  return text
    .toLowerCase()
    .normalize("NFC")
    .replace(/[ёі]/g, (c) => (c === "ё" ? "е" : "и"))
    .replace(/[а-яқғҳў]*[қғҳў][а-яқғҳў]*/g, toLatin)
    .replace(/(?<=[a-z])['’‘ʻʼ`´]/g, "")
    .replace(/[«»“”„"()[\]]/g, " ")
    .replace(/[‐‑–—]/g, "-")
    .replace(/[×*]/g, "x")
    .replace(/\u00ad/g, "")
    // one word, as in Russian: "non-sterile" is not a kind of sterile
    .replace(/\bnon[ -](?=steril)/g, "non")
    .replace(/\bsteril bolmagan/g, "nonsteril")
    // the old site called this brand so
    .replace(/\bone[ -]?aid\b/g, "own aid")
    .replace(/\s+/g, " ");
}

const RU_END =
  /(ями|ами|иями|ого|его|ому|ему|ыми|ими|ая|яя|ое|ее|ые|ие|ый|ий|ой|ей|ов|ев|ях|ах|ых|их|ам|ям|ом|ем|ую|юю|ою|ию|ия|ии|а|я|ы|и|у|ю|е|о|ь|й)$/;
const LAT_END = /(larini|laridan|lardan|larni|lari|larga|lar|ning|dan|ni|ga|li|si|es|s|i)$/;
/** Cuts the ending: перчатки, перчаток, перчаткам -> перчат(к) */
export function stem(word: string) {
  if (word.length < 4 || /\d/.test(word)) return word;
  const cut = /[а-я]/.test(word) ? word.replace(RU_END, "") : word.replace(LAT_END, "");
  return cut.length >= 3 ? cut : word;
}

/** How many letters differ, counted only up to `max`. */
function typos(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length];
}

/* ---------- what each product can be called ---------- */

/** Everyday words that the catalog names differently: "canula" for a catheter, "капельница" for a system. */
const ALSO: [ids: number[], words: string][] = [
  [[24, 25, 26], "канюля ангиокатетер венфлон внутривенный периферический катетер вв кубитальный kanyula venflon iv cannula kateter"],
  [[27, 28], "бабочка игла-бабочка кубитальная butterfly kapalak igna"],
  [[14, 15, 16, 19], "капельница система инфузионная для растворов капельницы tomizgich sistema infusion set drip tizim"],
  [[17, 18], "система для переливания крови кровь qon quyish blood transfusion set sistema"],
  [[8, 9, 10], "инсулинка инсулинки инсулиновый insulinli шприц"],
  [[1, 2, 3, 4, 5, 6, 7, 11, 12], "шприц spritz syringe shprits"],
  [[11], "жане шприц жане перфузор kd-ject"],
  [[13], "игла иголка мезотерапия needle igna"],
  [[20, 21, 22], "перчатки смотровые нестерильные диагностические резиновые нитрил qolqop gloves nitrile"],
  [[23], "перчатки латексные хирургические стерильные операционные jarrohlik qolqop surgical gloves"],
  [[182, 183, 184, 185, 186], "маска медицинская трехслойная лицевая mask niqob"],
  [[73, 74], "бахилы shoe covers baxila"],
  [[75, 76, 77, 78, 79], "шапочка шарлотка клип-берет колпак берет cap qalpoq"],
  [[148, 149, 150], "простынь простыня пеленка кушетка choyshab sheet рулон"],
  [[152], "полотенце sochiq towel"],
  [[151], "салфетки рулон wipes"],
  [[153, 154], "нагрудник фартук салфетка для пациента bib"],
  [[156], "шорты трусы shorts"],
  [[56, 57, 58, 59, 60, 61, 62, 63], "бинт марля перевязка bandage bint"],
  [[64, 65, 66, 67], "вата хлопок cotton paxta"],
  [[68, 69, 70], "марля отрез gauze doka"],
  [[71, 72], "салфетки марлевые стерильные gauze swabs"],
  [[49, 50, 51, 52, 53, 54, 55], "пластырь лейкопластырь бактерицидный plaster plastir yelim"],
  [[47], "лезвия лезвие для скальпеля blade tig"],
  [[48], "скальпель scalpel"],
  [[88, 89], "набор хирургический белье операционное surgical set"],
  [[90, 91, 92], "халат gown xalat"],
  [[93, 94, 95], "простыня операционная стерильная drape"],
  [[175], "электрокоагулятор ручка коагулятор карандаш cautery pencil"],
  [[31, 32, 33], "фолей фоллея уретральный мочевой урологический foley catheter siydik kateteri"],
  [[34], "нелатон уретральный nelaton"],
  [[35], "мочеприемник мешок для мочи urine bag"],
  [[39, 40], "зонд желудочный питательный назогастральный stomach tube oshqozon"],
  [[36], "зонд урогенитальный щеточка мазок"],
  [[41], "зажим пуповина clamp"],
  [[42], "шпатель эйра айре цитология"],
  [[44, 45], "зеркало куско влагалищное вагинальное speculum kozgu"],
  [[46], "гинекологический смотровой набор gyn set"],
  [[145, 146], "гель узи ультразвук ultrasound gel uzi"],
  [[147], "лента бумага экг кардиолента ecg paper ekg"],
  [[178, 179], "тонометр давление измеритель танометр tonometr blood pressure monitor bosim"],
  [[180], "фонендоскоп стетофонендоскоп стетоскоп stethoscope fonendoskop"],
  [[181], "градусник термометр thermometer gradusnik"],
  [[96, 97, 98, 101, 102, 103], "дезсредство дезинфицирующее средство дезинфектант disinfectant dezinfeksiya"],
  [[96], "хлорка хлор хлорные таблетки xlor"],
  [[99, 100], "антисептик санитайзер спирт для рук antiseptic sanitizer qol antiseptik"],
  [[107], "кбу кбсу контейнер для игл острых утилизация отходов sharps container"],
  [[155], "спиртовые салфетки спиртовая alcohol wipes swabs prep pads"],
  [[133, 134, 139, 140], "крафт пакет крафт-пакет стерилизация pouch reel kraft paket рулон"],
  [[109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122], "индикатор химический indicator"],
  [[137], "индикаторная лента скотч tape"],
  [[106], "узм мойка ультразвуковая ванна ultrasonic cleaner"],
  [[123, 124, 125, 126, 127, 128], "запаечная машина запаиватель упаковочный аппарат sealer"],
  [[104, 105], "проба азопирамовая фенолфталеиновая реактив"],
  [[157, 158, 159, 160, 161, 162, 163], "пробирка вакутейнер вакуумная для крови tube vacutainer probirka"],
  [[157, 158], "красная сыворотка биохимия активатор свертывания red clot activator qizil"],
  [[159], "синяя голубая цитрат коагулология коагулограмма citrate blue kok"],
  [[160], "желтая гель сыворотка биохимия gel yellow sariq"],
  [[161], "фиолетовая сиреневая эдта оак гематология edta purple lavender binafsha"],
  [[162, 163], "зеленая гепарин heparin green yashil"],
  [[164], "эппендорф микропробирка eppendorf"],
  [[166, 167], "иглы для забора крови вакуумные двусторонние blood collection needles"],
  [[168], "держатель холдер holder"],
  [[169], "дозатор пипетка pipette"],
  [[170, 171, 172], "наконечники носики tips"],
  [[173], "контейнер баночка для анализов мочи кала стаканчик specimen container urine cup банка"],
  [[174], "жгут турникет tourniquet"],
  [[176], "покровные стекла cover glass slips"],
  [[177], "предметные стекла slides glass"],
  [[30], "скарификатор ланцет lancet"],
  [[85], "слюноотсос слюноотсосы saliva ejector"],
  [[86], "набор стоматолога смотровой зонд зеркало пинцет dental kit"],
  [[87], "ватные валики роллы cotton rolls"],
  [[132], "пленка защитная barrier film"],
  [[80], "олива нос долфин"],
  [[81], "воронка отоскоп ушная ear specula"],
  [[84], "шпатель деревянный язык tongue depressor"],
  [[37, 38], "интубационная трубка эндотрахеальная эт endotracheal tube intubation"],
  [[141, 142, 143, 144], "спинальная игла спинномозговая анестезия spinal needle"],
  [[29], "кислородная канюля назальная nasal cannula oxygen"],
];
const SECTION_WORDS: Record<SectionKey, string> = {
  syr: "",
  iv: "",
  air: "анестезия",
  glove: "",
  linen: "одноразовое белье",
  gauze: "перевязочный",
  surg: "операционная",
  uro: "урология",
  gyn: "гинекология",
  diag: "диагностика",
  disinf: "дезинфекция",
  ster: "стерилизация",
  lab: "лаборатория анализ",
  dent: "стоматология лор",
};

/** Weight of a word: in the name it counts more than among the everyday synonyms. */
interface Entry {
  product: Product;
  words: Map<string, number>;
  /** The words of the name itself: Russian, then Uzbek and English. */
  names: string[][];
  rank: number;
}
const NOISE = new Set(
  (
    "для из на по в с со и или без под к от до шт штук штука уп упак упаковка пачка кор коробка пар пара рул рулон компл нужно надо хочу купить заказать пожалуйста " +
    "мл мм см л г гр мкл ch fr va bilan uchun dona quti qadoq juft kerak kk ta the of for with and pcs pack box pairs each please need размер размера номер цвет цвета rang olcham size color colour тип"
  ).split(" "),
);
/** Said about almost everything: they neither help nor get in the way. */
const SOFT = new Set(
  "одноразов медицинск мед слойн трехслойн компонентн трехкомпонентн неопудрен опудрен текстурирован неанатомическ качествен обычн взросл плотн размер смотров р-р 3-х 2-х 3х 2х 3-хслойн disposable medical ply layer bir martalik martal tibbiy qavat".split(" "),
);
/** If the product is of this kind and the order does not say so, others come first. */
const SPECIAL = ["детск", "инсулинов", "гипсов", "плазмен", "стоматологическ", "операц", "гепарин", "трансфузион"];
const SOFT_ROOTS = [...SOFT].filter((w) => w.length > 4);
const isSoft = (word: string) => SOFT.has(word) || SOFT_ROOTS.some((root) => word.startsWith(root));
const wordsOf = (text: string) =>
  plain(text)
    .split(/[^a-zа-я0-9./-]+/)
    .flatMap((w) => (w.includes("-") && !/\d/.test(w) ? [w, ...w.split("-")] : [w]))
    .map((w) => w.replace(/^[./-]+|[./-]+$/g, ""))
    .filter((w) => w.length > 1 && !NOISE.has(w));

const top = new Map<number, number>();
sections.forEach((s) => s.top.forEach((id, i) => top.set(parseInt(id, 10), i)));

const index: Entry[] = products.map((product) => {
  const words = new Map<string, number>();
  const put = (text: string, weight: number) => {
    for (const w of wordsOf(text)) {
      const key = stem(w);
      if (!/^\d+$/.test(key)) words.set(key, Math.max(words.get(key) ?? 0, weight));
    }
  };
  for (const lang of LANGS) put(say(product.name, lang), 1);
  for (const [ids, also] of ALSO) if (ids.includes(product.id)) put(also, 0.92);
  put(SECTION_WORDS[product.section], 0.45);
  const names = LANGS.map((lang) => [...new Set(wordsOf(say(product.name, lang)).map(stem))].filter((w) => !/^\d/.test(w)));
  return { product, words, names, rank: top.has(product.id) ? 3 - top.get(product.id)! : 0 };
});
/** Rare words say more about the product than "sterile" or "disposable". */
const spread = new Map<string, number>();
for (const { words } of index) for (const w of words.keys()) spread.set(w, (spread.get(w) ?? 0) + 1);

/** Every catalog word that looks like the given one, with how close it is. */
function lookup(word: string) {
  const out = new Map<string, number>();
  if (!word) return out;
  const max = word.length >= 8 ? 2 : 1;
  for (const key of spread.keys()) {
    let near = 0;
    if (key === word) near = 1;
    else if (word.length >= 3 && key.length >= 3 && (key.startsWith(word) || (word.startsWith(key) && key.length >= 4)))
      near = 0.9 - Math.min(0.3, Math.abs(key.length - word.length) * 0.03);
    else if (word.length >= 5 && key.length >= 4 && !/\d/.test(word)) {
      const d = typos(word, key, max);
      if (d <= max) near = 0.82 - d * 0.1;
    }
    if (near) out.set(key, near);
  }
  return out;
}
const cache = new Map<string, Map<string, number>>();
function nearby(word: string) {
  let out = cache.get(word);
  if (!out) {
    out = lookup(word);
    // typed in the other alphabet: "marlya", "дока"
    if (!out.size && /^[a-z]{3,}$/.test(word)) out = lookup(stem(toRussian(word)));
    else if (!out.size && /^[а-я]{3,}$/.test(word)) out = lookup(stem(toLatin(word)));
    if (cache.size > 2000) cache.clear();
    cache.set(word, out);
  }
  return out;
}
function fit(word: string, entry: Entry) {
  let best = 0;
  for (const [key, near] of nearby(word)) best = Math.max(best, near * (entry.words.get(key) ?? 0));
  return best;
}
/** How telling a word is: rare names say more than "sterile", unknown words say little. */
function telling(word: string) {
  if (isSoft(word)) return 0.12;
  let count = 0;
  for (const [key, near] of nearby(word)) if (near > 0.6) count = Math.max(count, spread.get(key) ?? 0);
  return count ? Math.max(0.35, 1 - Math.log(count) / 6) : 0.4;
}

/* ---------- sizes ---------- */

const LETTER: Record<string, string> = { хс: "xs", с: "s", м: "m", л: "l", хл: "xl", "2xs": "xs" };
const num = (s: string) => s.replace(",", ".").replace(/^0+(?=\d)/, "").replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");

/** Differences between sizes that are told in words. */
const SAID: [RegExp, string][] = [
  [/(?:без\s?игл[а-я]*|ignasiz|without (?:a )?needle|no needle)/g, "noneedle"],
  [/(?:luer|луер|люэр|люер)[\s-]?(?:lock|лок)/g, "luer"],
  [/(?:катетерн[а-я]* наконечник[а-я]*|kateter uchligi|catheter tip)/g, "tip"],
  [/(?:без ложк[а-я]*|qoshiqsiz|without (?:a )?spoon)/g, "nospoon"],
  [/(?:с ложк[а-я]*|qoshiqli|with (?:a )?spoon)/g, "spoon"],
  [/(?:шарик[а-я]*|sharcha[a-z]*|balls?)/g, "balls"],
  // every syringe comes with a needle, so it is not said about the size
  [/\sс игл[а-я]*/g, ""],
];

/** Marks that tell a size: "g20", "ml5", "fr16", "n15", "x90x260", "l:m", "mm7.5". */
function marks(text: string): { found: Set<string>; rest: string } {
  const found = new Set<string>();
  let s = ` ${plain(text)} `;
  const take = (re: RegExp, make: (m: RegExpMatchArray) => string) => {
    s = s.replace(re, (...a) => {
      found.add(make(a as unknown as RegExpMatchArray));
      return " ";
    });
  };
  for (const [re, name] of SAID)
    s = s.replace(re, () => {
      if (name) found.add(name);
      return " ";
    });
  const N = "(\\d+(?:[.,]\\d+)?)";
  const E = "(?=[\\s,;.)/]|$)";
  take(new RegExp(`${N}\\s?(?:мм|mm|см|sm|cm|м|m)?\\s?[xх]\\s?${N}\\s?(?:мм|mm|см|sm|cm|м|m)?${E}`, "g"), (m) => `x${num(m[1])}x${num(m[2])}`);
  take(new RegExp(`${N}\\s?[gг]\\s?/\\s?[mм]²?2?${E}`, "g"), (m) => `d${num(m[1])}`);
  // 135/280 is a pouch, 132/20 and 180/60 are sterilization programmes
  s = s.replace(/(?<=\s)(\d{2,3})\/(\d{2,3})(?=[\s,;.)]|$)/g, (all, a: string, b: string) => {
    if (+b < 80) return all;
    found.add(`x${a}x${b}`);
    return " ";
  });
  take(/(?<=\s)(\d{2})\s?[gг](?=[\s,;.)]|$)/g, (m) => `g${m[1]}`);
  take(/(?<=\s)[gг](\d{2})(?=[\s,;.)]|$)/g, (m) => `g${m[1]}`);
  take(new RegExp(`${N}\\s?(?:мкл|mkl|ul|µl)${E}`, "g"), (m) => `ul${num(m[1])}`);
  take(new RegExp(`${N}\\s?(?:мл|ml|куб[а-я]*|kub[a-z]*|cc)${E}`, "g"), (m) => `ml${num(m[1])}`);
  take(new RegExp(`${N}\\s?(?:ch/fr|ch|fr|фр|фр\\.|шр)${E}`, "g"), (m) => `fr${num(m[1])}`);
  take(new RegExp(`(?:ch/fr|ch|fr)\\s?${N}${E}`, "g"), (m) => `fr${num(m[1])}`);
  take(new RegExp(`(?:№|#|\\bno\\.?|(?<=\\s)n)\\s?${N}${E}`, "g"), (m) => `n${num(m[1])}`);
  take(new RegExp(`${N}\\s?(?:мм|mm)${E}`, "g"), (m) => `mm${num(m[1])}`);
  take(new RegExp(`${N}\\s?(?:см|cm|sm)${E}`, "g"), (m) => `cm${num(m[1])}`);
  take(new RegExp(`${N}\\s?(?:кг|kg)${E}`, "g"), (m) => `kg${num(m[1])}`);
  take(new RegExp(`${N}\\s?(?:гр|грамм[а-я]*|г|g|gr)${E}`, "g"), (m) => `gr${num(m[1])}`);
  take(new RegExp(`${N}\\s?(?:литр[а-я]*|л|l|litr[a-z]*)${E}`, "g"), (m) => `l${num(m[1])}`);
  take(new RegExp(`${N}\\s?(?:м|m|метр[а-я]*)${E}`, "g"), (m) => `m${num(m[1])}`);
  take(/(?<=\s)(xs|xl|s|m|l|хс|хл|с|м|л)(?=[\s,;.)]|$)/g, (m) => `l:${LETTER[m[1]] ?? m[1]}`);
  return { found, rest: s };
}

const sizeMarks = new Map<Size, { marks: Set<string>; bare: Set<string>; sides: Set<string> }>();
function marksOf(size: Size) {
  let entry = sizeMarks.get(size);
  if (!entry) {
    const all = new Set<string>();
    const bare = new Set<string>();
    for (const lang of LANGS) {
      const { found, rest } = marks(say(size.name, lang));
      found.forEach((m) => all.add(m));
      for (const m of rest.matchAll(/\d+(?:[.,]\d+)?/g)) bare.add(num(m[0]));
    }
    for (const m of all) if (/^[a-z]+\d/.test(m) && !m.startsWith("x")) bare.add(m.replace(/^[a-z]+/, ""));
    // "лента 80 мм" is enough for "80 мм × 20 м"
    const sides = new Set([...all].filter((m) => m.startsWith("x")).flatMap((m) => m.slice(1).split("x")));
    sizeMarks.set(size, (entry = { marks: all, bare, sides }));
  }
  return entry;
}

const colourWords: [stem: string, key: string][] = [
  ...Object.entries(colourNames).flatMap(([key, name]) => LANGS.map((l): [string, string] => [stem(plain(name[l]).trim()), key])),
  ["син", "blue"], ["голуб", "lightBlue"], ["белы", "white"], ["бел", "white"], ["черн", "black"], ["розов", "pink"], ["фиолет", "purple"], ["сиренев", "purple"], ["зелен", "green"], ["оранж", "orange"],
  ["kok", "blue"], ["oq", "white"], ["qora", "black"], ["pushti", "pink"], ["yashil", "green"], ["binafsha", "purple"],
];

/* ---------- one line ---------- */

const UNIT_WORDS =
  "шт|штук[а-я]*|уп|упак[а-я]*|пачк[а-я]*|пачек|пач|кор|короб[а-я]*|пар|пары|пара|рул|рулон[а-я]*|компл|комплект[а-я]*|набор[а-я]*|флак[а-я]*|бут[а-я]*|dona|quti[a-z]*|qadoq[a-z]*|juft|rulon[a-z]*|to.?plam|ta|pcs|pieces|pc|packs?|boxe?s?|pairs?|rolls?|sets?";
const PIECES = /^\s?(шт|dona|ta|pcs|pieces|pc)/;
const COUNTED = new RegExp(`((?<=^|\\s)\\d{1,3}(?: \\d{3})+|(?<=^|[\\sxх])\\d{1,7})\\s?(?:${UNIT_WORDS})(?=[\\s.,;)]|$)\\.?`);
const COUNTED_BEFORE = new RegExp(`(?<=\\s)(?:${UNIT_WORDS})\\.?\\s?[-:]?\\s?(\\d{1,6})(?=\\s|$)`);

interface Counted {
  n: number;
  rest: string;
  sure: boolean;
  /** "шт", not packs or boxes */
  pieces?: boolean;
  /** "15 100 шт" may also be size 15 and a hundred pieces, not fifteen thousand. */
  apart?: Counted;
}
/** Takes the quantity out of the line: "50 шт", "x50", "- 50" or just the last number. */
function quantityOf(text: string): Counted {
  // "50 шт/уп" tells about the pack, not how many are needed
  const s = ` ${plain(text).replace(/\d+ ?(?:шт|пар|dona|pcs)\.? ?\/ ?(?:уп|кор|quti|pack|box)[a-zа-я]*\.?/g, " ")} `;
  let m = COUNTED.exec(s);
  if (m) {
    const cut = m[1].lastIndexOf(" ");
    const pieces = PIECES.test(m[0].slice(m[1].length));
    return {
      n: parseInt(m[1].replace(/ /g, ""), 10),
      rest: s.replace(m[0], " "),
      sure: true,
      pieces,
      apart: cut > 0 && !m[1].endsWith("000") ? { n: parseInt(m[1].slice(cut + 1), 10), rest: s.replace(m[0], ` ${m[1].slice(0, cut)} `), sure: true, pieces } : undefined,
    };
  }
  m = COUNTED_BEFORE.exec(s);
  if (m) return { n: parseInt(m[1], 10), rest: s.replace(m[0], " "), sure: true };
  m = /(?<=\s)[xх]\s?(\d{1,6})\s*$/.exec(s) ?? /\s[-–:=]\s?(\d{1,6})\s*$/.exec(s);
  if (m) return { n: parseInt(m[1], 10), rest: s.slice(0, m.index), sure: true };
  return { n: 0, rest: s, sure: false };
}

const usual = (p: Product) => {
  const s = sections.find((x) => x.key === p.section)!;
  const own = s.top.find((id) => id.startsWith(`${p.id}|`));
  if (own) return variants.get(own)!;
  const list = variantsOf(p);
  // the middle size sells more often than the edges
  const sizes = p.sizes?.length ?? 1;
  return list[Math.floor((sizes - 1) / 2) * (p.colors?.length ?? 1)] ?? list[0];
};

/** The quantity from a table; `unit` is what is written beside it: "шт", "уп". */
export interface Given {
  n: number;
  unit?: string;
}
/** `prefer` puts forward what is in the warehouse. */
export function readLine(raw: string, given?: Given, prefer: (id: string) => boolean = () => false): OrderLine {
  const counted: Counted = given?.n
    ? { n: given.n, rest: ` ${plain(raw)} `, sure: true, pieces: PIECES.test(plain(given.unit ?? "")) }
    : quantityOf(raw);
  if (counted.apart) {
    const line = readCounted(raw, counted.apart, prefer);
    if (line.sizeFromNumber) return line;
  }
  return readCounted(raw, counted, prefer);
}

type Reading = OrderLine & { sizeFromNumber?: boolean };

function readCounted(raw: string, counted: Counted, prefer: (id: string) => boolean): Reading {
  const { found, rest } = marks(counted.rest);
  const bare = [...rest.matchAll(/(?<=[\s,;])(\d+(?:[.,]\d+)?)(?=[\s,;]|$)/g)].map((m) => num(m[1]));
  const all = wordsOf(rest);
  const words = all.filter((w) => !/^[\d.,/-]+$/.test(w));
  const programmes = all.filter((w) => /^\d+[/-]\d+$/.test(w));
  const stems = [...new Set(words.map(stem))];
  const latin = !/[а-я]/.test(rest);
  if (!stems.length && !programmes.length) return { raw, counted: counted.sure, sure: false, guesses: [] };

  const colour = stems.map((w) => colourWords.find(([key]) => w === key || (key.length > 2 && w.startsWith(key)))?.[1]).find(Boolean);
  const weights = stems.map(telling);
  const whole = weights.reduce((a, b) => a + b, 0) || 1;
  const scored: (Omit<Guess, "quantity"> & { usedBare?: string; size?: Size })[] = [];

  for (const entry of index) {
    const p = entry.product;
    let got = 0;
    let strongest = 0;
    stems.forEach((w, i) => {
      const f = fit(w, entry) * weights[i];
      got += f || (colour && colourWords.some(([key]) => w.startsWith(key)) && p.colors?.some((c) => c.key === colour) ? weights[i] : 0);
      strongest = Math.max(strongest, f);
    });
    let score = stems.length ? got / whole : 0;
    const name = plain(say(p.name, "ru"));
    for (const c of programmes) if (name.includes(c)) score += 0.5;
    if (score < 0.42 || (strongest < 0.2 && !programmes.length)) continue;

    // the size: marks first ("20G"), then a bare number that this product really has
    let size: Size | undefined;
    let usedBare: string | undefined;
    if (p.sizes) {
      let best = 0;
      let named = 0;
      for (const z of p.sizes) {
        const hit = sizeHit(found, marksOf(z));
        if (hit > best) {
          best = hit;
          named = Math.ceil(hit);
          size = z;
        }
      }
      if (!size) {
        usedBare = bare.find((b) => p.sizes!.some((z) => marksOf(z).bare.has(b)));
        if (usedBare) size = p.sizes.find((z) => marksOf(z).bare.has(usedBare!));
      }
      score += size ? 0.12 - 0.05 * Math.max(0, found.size - named) : found.size ? -0.22 : 0;
    } else if (found.size) {
      // the size is a part of the name: "Септодез 1 л", "Бинт 7 м × 14 см"
      const own = marks(LANGS.map((l) => say(p.name, l)).join(" ")).found;
      const kind = (m: string) => m.replace(/[\d.].*$/, "");
      const hit = [...found].filter((m) => own.has(m)).length;
      const clash = [...found].some((m) => !own.has(m) && [...own].some((o) => kind(o) === kind(m)));
      score += hit ? 0.16 * hit : clash ? -0.12 : -0.04;
    }

    const base = usual(p);
    const wanted = p.colors?.some((c) => c.key === colour) ? colour : undefined;
    const pick = (z: string | undefined) => {
      if (!p.colors) return variantId(p, z);
      if (wanted) return variantId(p, z, wanted);
      return p.colors.map((c) => variantId(p, z, c.key)).find(prefer) ?? variantId(p, z, base.colour ?? p.colors[0].key);
    };
    let id = pick(size?.key ?? base.size?.key);
    if (p.sizes && !size && !prefer(id)) id = p.sizes.map((z) => pick(z.key)).find(prefer) ?? id;

    if (colour && !wanted && p.colors) score -= 0.12;
    if (SPECIAL.some((k) => entry.names[0].some((w) => w.startsWith(k)) && !stems.some((w) => fit(w, entry) > 0.6 && nearSpecial(w, k)))) score -= 0.07;
    const named = latin ? entry.names.slice(1) : entry.names.slice(0, 1);
    score -= 0.012 * Math.min(5, ...named.map((n) => n.filter((w) => !stems.some((x) => x === w || w.startsWith(x))).length));
    if (prefer(id)) score += 0.05;
    score += entry.rank * 0.01;
    scored.push({ product: p, id, sizeOpen: Boolean(p.sizes && p.sizes.length > 1 && !size), score, usedBare, size });
  }

  scored.sort((a, b) => b.score - a.score || a.product.id - b.product.id);
  const lead = scored[0];
  const guesses = lead ? scored.filter((g) => g.score > lead.score - 0.3 && g.score > 0.42).slice(0, 8) : [];

  let { n, sure } = counted;
  if (!sure) {
    // what is left after the size is the quantity
    const at = lead?.usedBare === undefined ? -1 : bare.indexOf(lead.usedBare);
    const left = bare.filter((b, i) => i !== at && /^\d+$/.test(b)).pop();
    if (left) {
      n = parseInt(left, 10);
      sure = true;
    }
  }
  return {
    raw: raw.trim(),
    counted: sure,
    sure: Boolean(lead && lead.score > 0.6),
    sizeFromNumber: lead?.usedBare !== undefined,
    guesses: guesses.map(({ product: p, id, sizeOpen, score, size }) => ({ product: p, sizeOpen, score, id, quantity: Math.min(99999, n || 1), ...(counted.pieces ? inPacks(p, id, n, size) : {}) })),
  };
}

const nearSpecial = (word: string, kind: string) => [...nearby(word).keys()].some((k) => k.startsWith(kind) || kind.startsWith(k));

function sizeHit(found: Set<string>, own: ReturnType<typeof marksOf>) {
  let hit = 0;
  for (const m of found) {
    const value = m.replace(/^[a-z]+/, "");
    if (own.marks.has(m)) hit += 1;
    else if (/^n\d/.test(m) && own.bare.has(value)) hit += 0.9;
    else if (/^(mm|cm|ml|fr|l|m)\d/.test(m) && own.bare.has(value)) hit += 0.6;
    else if (/^(mm|cm|m)\d/.test(m) && own.sides.has(value)) hit += 0.5;
  }
  return hit;
}

/** "Маски 500 шт" are ten boxes of 50; "спиртовые салфетки 3 шт" are three packs. */
function inPacks(p: Product, id: string, n: number, size?: Size): Partial<Guess> {
  if (p.unit !== "pack" && p.unit !== "box") return {};
  let pack = size?.pack ?? variants.get(id)!.pack;
  let better = id;
  let sizeOpen: boolean | undefined;
  if (!size && p.sizes?.some((z) => z.pack)) {
    const fits = p.sizes.filter((z) => z.pack && z.pack <= n).sort((a, b) => b.pack! - a.pack!);
    const z = fits.find((x) => n % x.pack! === 0) ?? fits[0];
    if (z) {
      pack = z.pack;
      better = variantId(p, z.key, variants.get(id)!.colour);
      sizeOpen = false;
    }
  }
  if (!pack || n < pack / 2) return {};
  return { id: better, quantity: Math.ceil(n / pack), pieces: n, ...(sizeOpen === undefined ? {} : { sizeOpen }) };
}

/** Splits free text into lines. A comma inside a number stays: "2,5 мл". */
export function splitOrder(text: string): string[][] {
  return text
    .split(/\n|;/)
    .map((row) =>
      row
        .replace(/^\s*(?:\d{1,3}[.)]\s+|[-•*–]\s+)/, "")
        .split(/,(?!\d)|(?<!\d),|\s(?:и|va|and|плюс|\+)\s(?=\p{L})/u)
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .filter((row) => row.length);
}

/** Only sizes, amounts and soft words: the end of the previous phrase, not a new product. */
function isTail(text: string) {
  const { rest } = marks(quantityOf(text).rest);
  return wordsOf(rest)
    .filter((w) => !/^[\d.,/-]+$/.test(w))
    .map(stem)
    .every((w) => isSoft(w) || colourWords.some(([key]) => w === key));
}

export function readOrder(text: string, prefer?: (id: string) => boolean): OrderLine[] {
  const out: OrderLine[] = [];
  for (const row of splitOrder(text)) {
    let last = "";
    for (const part of row) {
      if (last && isTail(part)) {
        last += ` ${part}`;
        out[out.length - 1] = readLine(last, undefined, prefer);
      } else if (/\p{L}{2}|\d\/\d/u.test(part)) {
        last = part;
        out.push(readLine(part, undefined, prefer));
      }
    }
  }
  return out;
}

/** Search in the catalog: the same reading, but every product that fits. */
export function findProducts(query: string): Product[] {
  const { found, rest } = marks(quantityOf(query).rest);
  const all = [...new Set(wordsOf(rest).map(stem))];
  // "disposable", "3-ply": said of almost everything, so they only change the order
  const exact = all.filter((w) => !isSoft(w));
  const words = exact.length ? exact : all;
  const soft = exact.length ? all.filter(isSoft) : [];
  if (!words.length && !found.size) return [];
  const out: { p: Product; score: number }[] = [];
  for (const entry of index) {
    const fits = words.map((w) => (/^\d+[/-]\d+$/.test(w) ? (plain(say(entry.product.name, "ru")).includes(w) ? 1 : 0) : fit(w, entry)));
    if (fits.some((f) => f < 0.5)) continue;
    const sized = [...found].filter((m) => (entry.product.sizes ?? []).some((z) => marksOf(z).marks.has(m)) || marks(say(entry.product.name, "ru")).found.has(m)).length;
    if (found.size && !sized) continue;
    out.push({ p: entry.product, score: fits.reduce((a, b) => a + b, 0) / (words.length || 1) + sized * 0.2 + soft.filter((w) => fit(w, entry) >= 0.5).length * 0.1 + entry.rank * 0.01 });
  }
  return out.sort((a, b) => b.score - a.score || a.p.id - b.p.id).map((x) => x.p);
}
