/**
 * The order as a PDF: an invoice when the company details are filled in, otherwise a
 * request with the same goods and sums, so nobody pays to unknown details.
 */
const path = require("path");
const catalog = require("./catalog");
const { getCompany, isComplete } = require("./company");
const { labelOf, isPaid } = require("./orders");
const { formatPhone } = require("./phone");
const { money, tashkent } = require("./text");
const { siteUrl } = require("./env");

const FONT = path.join(__dirname, "../assets/fonts/Medicare-Regular.ttf");
const BOLD = path.join(__dirname, "../assets/fonts/Medicare-Bold.ttf");

const T = {
  ru: {
    invoice: "Счёт на оплату", request: "Заявка", from: "от", buyer: "Покупатель", seller: "Продавец", inn: "ИНН", phone: "Телефон",
    address: "Адрес доставки", sellerAddress: "Адрес", bank: "Банк", account: "Р/с", mfo: "МФО", item: "Товар", qty: "Кол-во", price: "Цена", sum: "Сумма",
    total: "Итого", vat: "в том числе НДС", currency: "сум", toOrder: "под заказ", paid: "ОПЛАЧЕН", director: "Руководитель", comment: "Комментарий",
    note: "Это заявка, не счёт. Счёт с реквизитами пришлёт менеджер после подтверждения.", page: (a, b) => `Страница ${a} из ${b}`,
  },
  uz: {
    invoice: "To‘lov uchun hisob", request: "Buyurtma", from: "sana", buyer: "Xaridor", seller: "Sotuvchi", inn: "STIR", phone: "Telefon",
    address: "Yetkazish manzili", sellerAddress: "Manzil", bank: "Bank", account: "H/r", mfo: "MFO", item: "Mahsulot", qty: "Soni", price: "Narxi", sum: "Summa",
    total: "Jami", vat: "shu jumladan QQS", currency: "so‘m", toOrder: "buyurtma asosida", paid: "TO‘LANGAN", director: "Rahbar", comment: "Izoh",
    note: "Bu buyurtma, hisob emas. Rekvizitlar bilan hisobni menejer tasdiqlagandan keyin yuboradi.", page: (a, b) => `${a}-sahifa, jami ${b}`,
  },
  en: {
    invoice: "Invoice", request: "Order request", from: "of", buyer: "Buyer", seller: "Seller", inn: "Tax ID", phone: "Phone",
    address: "Delivery address", sellerAddress: "Address", bank: "Bank", account: "Account", mfo: "Bank code (MFO)", item: "Item", qty: "Qty", price: "Price", sum: "Sum",
    total: "Total", vat: "including VAT", currency: "UZS", toOrder: "special order", paid: "PAID", director: "Director", comment: "Comment",
    note: "This is a request, not an invoice. A manager sends the invoice with bank details after confirming the order.", page: (a, b) => `Page ${a} of ${b}`,
  },
};

const INK = "#0b1420", SOFT = "#5b6776", LINE = "#d5dbe2", RED = "#d02830";
const LEFT = 42, RIGHT = 553, WIDTH = RIGHT - LEFT;

async function invoicePdf(order, wanted) {
  // its fonts library is an ES module: require() of such ones fails before Node 20.19 and 22.12, import() never does
  const { default: PDFDocument } = await import("pdfkit");
  const locale = catalog.lang(wanted || order.locale);
  const t = T[locale];
  const company = await getCompany();
  const isInvoice = isComplete(company);
  const number = labelOf(order);
  const { date } = tashkent(order.createdAt || order.date || new Date());
  const c = order.customer || {};

  const doc = new PDFDocument({ size: "A4", margins: { top: 42, bottom: 48, left: LEFT, right: 42 }, bufferPages: true, info: { Title: `${isInvoice ? t.invoice : t.request} № ${number}`, Author: company.name || "Medicare" } });
  const chunks = [];
  doc.on("data", (x) => chunks.push(x));
  const done = new Promise((resolve, reject) => doc.on("end", resolve).on("error", reject));
  doc.registerFont("r", FONT).registerFont("b", BOLD);

  // names and addresses are typed by people: signs the font does not have are left out
  const known = doc.font("r")._font.font;
  const safe = (s) => [...String(s ?? "")].filter((ch) => known.hasGlyphForCodePoint(ch.codePointAt(0))).join("");
  const text = (s, x, y, o = {}) => doc.font(o.bold ? "b" : "r").fontSize(o.size || 9.5).fillColor(o.color || INK).text(safe(s), x, y, { lineGap: 1.5, ...o });
  const rule = (y, color = LINE, w = 0.7) => doc.moveTo(LEFT, y).lineTo(RIGHT, y).lineWidth(w).strokeColor(color).stroke();

  /* head */
  text("Medicare", LEFT, 42, { bold: true, size: 13, color: "#083860" });
  text(`${siteUrl().replace(/^https?:\/\//, "")}   +998 55 901 30 22`, LEFT, 44, { width: WIDTH, align: "right", color: SOFT, size: 9 });
  text(`${isInvoice ? t.invoice : t.request} № ${number}`, LEFT, 74, { bold: true, size: 25, width: WIDTH - 110 });
  if (isPaid(order)) {
    doc.save().roundedRect(RIGHT - 96, 80, 96, 24, 12).fill("#167c47").restore();
    text(t.paid, RIGHT - 96, 86.5, { bold: true, size: 9.5, color: "#fff", width: 96, align: "center" });
  }
  text(`${t.from} ${date}`, LEFT, doc.y + 2, { color: SOFT });
  let y = doc.y + 14;

  /* seller and buyer, two columns */
  const column = (title, rows, x) => {
    text(title, x, y, { color: SOFT, size: 8.5 });
    let cy = doc.y + 2;
    for (const [value, bold] of rows) {
      text(value, x, cy, { bold, width: WIDTH / 2 - 14, size: bold ? 10.5 : 9.5 });
      cy = doc.y + 1.5;
    }
    return cy;
  };
  const buyer = [
    [c.company || c.fullName || "", true],
    c.inn && [`${t.inn} ${c.inn}`],
    c.company && c.fullName && [c.fullName],
    c.phone && [formatPhone(c.phone)],
    c.address && [`${t.address}: ${c.address}`],
    c.comment && [`${t.comment}: ${c.comment}`],
  ].filter(Boolean);
  const seller = [
    [company.name || "Medicare", true],
    company.inn && [`${t.inn} ${company.inn}`],
    company.address && [company.address],
    company.bank && [`${t.bank}: ${company.bank}`],
    company.account && [`${t.account} ${company.account}`],
    company.mfo && [`${t.mfo} ${company.mfo}`],
    company.phone && [company.phone],
  ].filter(Boolean);
  y = Math.max(column(t.seller, seller, LEFT), column(t.buyer, buyer, LEFT + WIDTH / 2 + 14)) + 14;

  /* goods */
  const X = { n: LEFT, name: LEFT + 24, qty: 318, price: 392, sum: 468 };
  const W = { n: 20, name: 318 - LEFT - 24 - 10, qty: 66, price: 68, sum: RIGHT - 468 };
  const header = () => {
    rule(y, INK, 1.2);
    y += 6;
    const o = { size: 8.5, color: SOFT };
    text("№", X.n, y, o);
    text(t.item, X.name, y, o);
    text(t.qty, X.qty, y, { ...o, width: W.qty, align: "right" });
    text(t.price, X.price, y, { ...o, width: W.price, align: "right" });
    text(`${t.sum}, ${t.currency}`, X.sum - 8, y, { ...o, width: W.sum + 8, align: "right" });
    y += 16;
  };
  const newPage = () => {
    doc.addPage();
    y = 42;
    header();
  };
  header();
  order.items.forEach((item, i) => {
    const v = catalog.findVariant({ productId: item.productId, size: item.size, color: item.color });
    const name = v ? catalog.variantName(v, locale) : item.name;
    const full = safe(item.toOrder && !isPaid(order) ? `${name} (${t.toOrder})` : name);
    const h = doc.font("r").fontSize(9.5).heightOfString(full, { width: W.name, lineGap: 1.5 });
    if (y + h + 14 > 780) newPage();
    rule(y);
    y += 5;
    text(String(i + 1), X.n, y, { color: SOFT });
    text(full, X.name, y, { width: W.name });
    text(`${money(item.quantity)} ${catalog.unitName(item.unit || (v && v.unit), locale)}`, X.qty - 14, y, { width: W.qty + 14, align: "right" });
    text(money(item.price), X.price, y, { width: W.price, align: "right" });
    text(money(item.price * item.quantity), X.sum, y, { width: W.sum, align: "right" });
    y += h + 5;
  });
  rule(y, INK, 1.2);

  /* total */
  if (y > 660) {
    doc.addPage();
    y = 42;
  }
  y += 14;
  text(t.total, LEFT, y + 6, { size: 11 });
  text(`${money(order.amount)} ${t.currency}`, LEFT, y, { bold: true, size: 19, width: WIDTH, align: "right" });
  y = doc.y + 2;
  if (isInvoice && company.vat) {
    const vat = order.items.reduce((s, i) => s + (i.price * i.quantity * (i.vat_percent ?? 12)) / (100 + (i.vat_percent ?? 12)), 0);
    text(`${t.vat}: ${money(vat)} ${t.currency}`, LEFT, y, { width: WIDTH, align: "right", color: SOFT });
    y = doc.y;
  }
  if (isInvoice) {
    y += 34;
    text(t.director, LEFT, y, { color: SOFT });
    doc.moveTo(LEFT + 80, y + 11).lineTo(LEFT + 230, y + 11).lineWidth(0.7).strokeColor(INK).stroke();
    text(company.director, LEFT + 240, y, { width: 260 });
  } else {
    text(t.note, LEFT, y + 18, { width: WIDTH, color: RED });
  }

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // or the line below the margin would open one more page
    text(t.page(i + 1, count), LEFT, 806, { width: WIDTH, align: "right", size: 8, color: SOFT });
  }
  doc.end();
  await done;
  return { buffer: Buffer.concat(chunks), name: `${isInvoice ? t.invoice : t.request} ${number}.pdf` };
}

module.exports = { invoicePdf };
