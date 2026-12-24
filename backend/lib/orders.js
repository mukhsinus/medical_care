/**
 * Orders: prices are counted here and nowhere else, a client only says what and how many.
 */
const crypto = require("crypto");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const Counter = require("../models/Counter");
const TelegramChat = require("../models/TelegramChat");
const catalog = require("./catalog");
const { clientIp } = require("./clientIp");
const payments = require("./payments");
const stock = require("./stock");
const { ApiError } = require("./errors");
const { normalizePhone, formatPhone } = require("./phone");
const { escapeHtml, money, clean } = require("./text");
const { siteUrl } = require("./env");
const telegram = require("./telegram");

const MAX_LINES = 500;
const MAX_QUANTITY = 1_000_000;

const minOrder = () => {
  const n = Number(process.env.MIN_ORDER_AMOUNT);
  return Number.isFinite(n) && n >= 0 && process.env.MIN_ORDER_AMOUNT !== "" ? n : 500_000;
};

/* ---------------------------------------------------------------- prices */

/** Turn what the client sent into priced lines. Equal lines are added together. */
async function quote(items) {
  if (!Array.isArray(items) || !items.length) throw new ApiError(400, "EMPTY", "В коробке пусто");
  if (items.length > MAX_LINES) throw new ApiError(400, "TOO_MANY_LINES", `В одном заказе не больше ${MAX_LINES} строк`);

  const merged = new Map();
  const unknown = [];
  for (const item of items) {
    const variant = catalog.findVariant(item);
    const quantity = Number(item && item.quantity);
    if (!variant) {
      unknown.push({ productId: item && item.productId, size: item && item.size, color: item && item.color });
      continue;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY)
      throw new ApiError(400, "BAD_QUANTITY", "Количество должно быть целым числом больше нуля", { item: variant.id });
    const line = merged.get(variant.id) || { variant, quantity: 0 };
    line.quantity += quantity;
    merged.set(variant.id, line);
  }
  if (unknown.length) throw new ApiError(409, "UNKNOWN_ITEM", "Некоторых товаров больше нет в каталоге", { items: unknown });

  const lines = [...merged.values()];
  const rows = await stock.stockFor(lines.map((l) => l.variant.productId));
  let total = 0;
  for (const line of lines) {
    const row = rows.get(line.variant.id);
    line.price = Math.round(row && row.price != null ? row.price : line.variant.price);
    line.available = row ? row.quantity || 0 : 0;
    line.toOrder = line.quantity > line.available;
    line.off = !!row && row.isAvailable === false;
    total += line.price * line.quantity;
  }
  return { lines, total };
}

const quoteView = ({ lines, total }) => ({
  total,
  minOrder: minOrder(),
  items: lines.map((l) => ({
    id: l.variant.id,
    quantity: l.quantity,
    price: l.price,
    available: l.available,
    toOrder: l.toOrder,
    off: l.off,
  })),
});

/* ---------------------------------------------------------------- create */

function readContact(raw, user) {
  const c = raw || {};
  const contact = {
    fullName: clean(c.name, 120) || (user && user.name) || "",
    phone: normalizePhone(c.phone) || (!c.phone && user ? normalizePhone(user.phone) : null),
    address: clean(c.address, 400),
    company: clean(c.company, 200),
    inn: clean(c.inn, 20).replace(/\D/g, ""),
    comment: clean(c.comment, 1000),
  };
  if (contact.fullName.length < 2) throw new ApiError(400, "NEED_NAME", "Напишите, как к вам обращаться");
  if (!contact.phone) throw new ApiError(400, "BAD_PHONE", "Проверьте номер телефона");
  if (contact.address.length < 3) throw new ApiError(400, "NEED_ADDRESS", "Напишите, куда привезти заказ");
  return contact;
}

/**
 * Save an order. Returns {order, repeated}: repeated is true when the same button press
 * came twice (a slow network, a double click), then nothing new is made.
 */
async function createOrder({ body, user, req, skipMinimum = false }) {
  const requestId = clean(body.requestId, 80) || undefined;
  if (requestId) {
    const before = await Order.findOne({ requestId });
    if (before) return { order: before, repeated: true };
  }

  const priced = await quote(body.items);
  const off = priced.lines.filter((l) => l.off);
  if (off.length)
    throw new ApiError(409, "NOT_FOR_SALE", "Часть товаров сейчас не продаётся", { items: off.map((l) => l.variant.id) });

  const min = minOrder();
  if (!skipMinimum && priced.total < min)
    throw new ApiError(400, "MIN_ORDER", `Заказ от ${money(min)} сум, сейчас ${money(priced.total)}`, { min, total: priced.total });
  if (body.total != null && Math.round(Number(body.total)) !== priced.total)
    throw new ApiError(409, "PRICE_CHANGED", `Цены обновились: теперь ${money(priced.total)} сум`, { quote: quoteView(priced) });

  const provider = body.payment || "invoice";
  if (provider !== "invoice") {
    if (!payments.isOn(provider)) throw new ApiError(400, "PAYMENT_OFF", "Этот способ оплаты сейчас недоступен");
    assertFiscal(priced.lines);
  }
  const contact = readContact(body.contact, user);
  const locale = catalog.lang(body.locale);

  const data = {
    accessKey: crypto.randomBytes(12).toString("base64url"),
    requestId,
    locale,
    userId: user ? user._id : undefined,
    isGuest: !user,
    items: priced.lines.map((l) => ({
      productId: String(l.variant.productId),
      name: catalog.variantName(l.variant, "ru"),
      size: l.variant.size || undefined,
      color: l.variant.color || undefined,
      unit: l.variant.unit,
      quantity: l.quantity,
      price: l.price,
      toOrder: l.toOrder,
      ikpuCode: l.variant.ikpu || undefined,
      package_code: l.variant.packageCode || undefined,
      vat_percent: l.variant.vat,
    })),
    amount: priced.total,
    status: "new",
    history: [{ status: "new", by: "client" }],
    paymentProvider: provider,
    paymentStatus: "pending",
    customer: contact,
    meta: { ip: req && clientIp(req), userAgent: req && clean(req.headers["user-agent"], 300) },
  };
  for (let attempt = 0; ; attempt++) {
    try {
      return { order: await Order.create({ ...data, number: await nextNumber(attempt > 0) }), repeated: false };
    } catch (err) {
      if (err.code !== 11000) throw err;
      const before = requestId && (await Order.findOne({ requestId }));
      if (before) return { order: before, repeated: true };
      if (attempt >= 8) throw err;
    }
  }
}

/** `taken`: the last number exists already, so the counter lags behind the orders, as in a restored copy of the database. */
async function nextNumber(taken) {
  if (taken) {
    const last = await Order.findOne({ number: { $gt: 0 } }).sort({ number: -1 }).select("number").lean();
    if (last) await Counter.updateOne({ _id: "order" }, { $max: { seq: last.number - 1000 } });
  }
  return 1000 + (await Counter.next("order"));
}

/** The tax receipt needs an IKPU code for every line. */
function assertFiscal(lines) {
  const items = lines.filter((l) => !(l.variant ? l.variant.ikpu : l.ikpuCode));
  if (items.length)
    throw new ApiError(400, "NO_FISCAL_CODE", "Этот заказ можно оплатить только по счёту: у части товаров нет кода ИКПУ", {
      items: items.map((l) => (l.variant ? l.variant.id : l.name)),
    });
}

/* ---------------------------------------------------------------- read */

/** Orders made before the new site have only a payment status. */
function statusOf(order) {
  if (order.status) return order.status;
  if (order.paymentStatus === "completed") return "confirmed";
  if (["cancelled", "failed", "refunded"].includes(order.paymentStatus)) return "cancelled";
  return "unfinished";
}

const isPaid = (order) => order.paymentStatus === "completed";
const canPay = (order) =>
  ["new", "confirmed", "shipped", "delivered"].includes(order.status) && !["completed", "refunded"].includes(order.paymentStatus);
const canCancel = (order) => order.status === "new" && !["completed", "processing", "refunded"].includes(order.paymentStatus);

/** What people call the order: its number, or the end of its id for the old ones. */
const labelOf = (order) => (order.number ? String(order.number) : String(order._id).slice(-6).toUpperCase());

function itemVariant(item) {
  return catalog.findVariant({ productId: item.productId, size: item.size, color: item.color });
}

function viewOrder(order, { manager = false } = {}) {
  const c = order.customer || {};
  const view = {
    id: String(order._id),
    key: order.accessKey || null,
    number: labelOf(order),
    createdAt: order.createdAt || order.date,
    locale: order.locale || "ru",
    status: statusOf(order),
    history: (order.history || []).map((h) => ({ status: h.status, at: h.at, ...(manager ? { by: h.by, note: h.note } : {}) })),
    payment: {
      provider: order.paymentProvider,
      status: order.paymentStatus,
      paidAt: order.paidAt || (isPaid(order) ? order.meta?.paycomPerformedAt || order.meta?.uzumConfirmedAt || order.updatedAt : null),
      canPay: canPay(order),
      online: (order.items || []).every((i) => i.ikpuCode),
      receipt: (order.fiscal && order.fiscal.qr_code_url) || null,
    },
    canCancel: canCancel(order),
    total: order.amount,
    items: (order.items || []).map((i) => {
      const v = itemVariant(i);
      return {
        id: v ? v.id : null,
        name: i.name,
        unit: i.unit || (v ? v.unit : "pcs"),
        quantity: i.quantity,
        price: i.price,
        toOrder: !!i.toOrder,
        ...(manager ? { deducted: i.deducted || 0 } : {}),
      };
    }),
    customer: {
      name: c.fullName || "",
      phone: c.phone || "",
      address: c.address || "",
      company: c.company || "",
      inn: c.inn || "",
      comment: c.comment || "",
    },
  };
  if (manager) {
    view.managerNote = order.managerNote || "";
    view.userId = order.userId ? String(order.userId) : null;
    view.stockDeducted = !!order.stockDeducted;
    view.transactionId = order.providerTransactionId || null;
  }
  return view;
}

const sameKey = (a, b) => {
  if (!a || !b) return false;
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

/** The order, if this visitor may see it: by its key, as its owner or as an admin. */
async function findForVisitor(id, { key, user }) {
  const order = mongoose.isValidObjectId(id) ? await Order.findById(id) : null;
  const allowed =
    order &&
    (sameKey(order.accessKey, key) || (user && (user.role === "admin" || String(order.userId || "") === String(user._id))));
  if (!allowed) throw new ApiError(404, "NO_ORDER", "Заказ не найден");
  return order;
}

/* ---------------------------------------------------------------- change */

const STATUS_RU = {
  new: "Новый",
  confirmed: "Подтверждён",
  shipped: "В пути",
  delivered: "Доставлен",
  cancelled: "Отменён",
  unfinished: "Не оформлен до конца",
};
const PROVIDER_RU = { invoice: "Счёт", payme: "Payme", click: "Click", uzum: "Uzum" };

async function setStatus(order, status, { by, note } = {}) {
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status ?? null },
    { $set: { status }, $push: { history: { status, by, note, at: new Date() } } },
    { returnDocument: "after" }
  );
  if (!updated) throw new ApiError(409, "CHANGED", "Заказ уже изменили, обновите страницу");
  if (["confirmed", "shipped", "delivered"].includes(status)) await stock.deductStock(updated);
  if (status === "cancelled") await stock.returnStock(updated._id);
  return Order.findById(order._id);
}

/**
 * The money has come. `where` must hold the state in which it may come: of two equal
 * calls only one finds the order, so goods are taken and people are told once.
 */
async function markPaid(where, set = {}, push = {}, who = { by: "payment" }) {
  const at = new Date();
  const order = await Order.findOneAndUpdate(
    where,
    {
      $set: { paymentStatus: "completed", paidAt: at, callbackVerified: true, ...set },
      $push: { history: { status: "paid", ...who, at }, ...push },
    },
    { returnDocument: "after" }
  );
  if (!order) return null;
  // the answer to the payment system does not wait for messages
  await stock.deductStock(order).catch((e) => console.error("[STOCK]", e.message));
  notifyPaid(order);
  return order;
}

async function markRefunded(where, set = {}) {
  const at = new Date();
  const order = await Order.findOneAndUpdate(
    where,
    { $set: { paymentStatus: "refunded", ...set }, $push: { history: { status: "refunded", by: "payment", at } } },
    { returnDocument: "after" }
  );
  if (!order) return null;
  if (["new", "confirmed"].includes(order.status)) {
    await Order.updateOne({ _id: order._id }, { $set: { status: "cancelled" } });
    await stock.returnStock(order._id).catch((e) => console.error("[STOCK]", e.message));
  }
  telegram.notifyManagers(`↩️ <b>Возврат оплаты, заказ № ${labelOf(order)}</b>\n${money(order.amount)} сум, ${PROVIDER_RU[order.paymentProvider]}`);
  return order;
}

/* ---------------------------------------------------------------- messages */

const adminUrl = (order) => `${siteUrl()}/admin/orders/${order._id}`;

function managerCard(order, title) {
  const c = order.customer || {};
  const paid = isPaid(order);
  const how =
    order.paymentProvider === "invoice"
      ? paid ? "счёт, оплачен ✅" : "по счёту"
      : `${PROVIDER_RU[order.paymentProvider]}, ${paid ? "оплачен ✅" : "ещё не оплачен"}`;
  const head = [
    title,
    `Сумма: <b>${money(order.amount)} сум</b>`,
    `Оплата: ${how}`,
    "",
    `${escapeHtml(c.fullName || "Без имени")}, ${escapeHtml(formatPhone(c.phone))}`,
    c.company ? `Организация: ${escapeHtml(c.company)}${c.inn ? `, ИНН ${escapeHtml(c.inn)}` : ""}` : null,
    c.address ? `Адрес: ${escapeHtml(c.address)}` : null,
    c.comment ? `Комментарий: ${escapeHtml(c.comment)}` : null,
    "",
  ].filter((line) => line !== null);
  const tail = ["", `<a href="${adminUrl(order)}">Открыть заказ</a>`];

  // a Telegram message holds 4096 characters
  let size = head.concat(tail).join("\n").length;
  const rows = [];
  for (const [i, item] of order.items.entries()) {
    const unit = catalog.unitName(item.unit, "ru");
    const row = `${i + 1}. ${escapeHtml(item.name)}: ${item.quantity} ${unit} × ${money(item.price)} = ${money(item.price * item.quantity)}${item.toOrder ? " <i>(под заказ)</i>" : ""}`;
    size += row.length + 1;
    if (size > 3800) {
      rows.push(`…и ещё ${order.items.length - i}`);
      break;
    }
    rows.push(row);
  }
  return [...head, ...rows, ...tail].join("\n");
}

const notifyNew = (order) => telegram.notifyManagers(managerCard(order, `🧾 <b>Новый заказ № ${labelOf(order)}</b>`));

function notifyPaid(order) {
  notifyClient(order, "paid");
  return telegram.notifyManagers(managerCard(order, `💳 <b>Оплачен заказ № ${labelOf(order)}</b>`));
}

const notifyCancelledByClient = (order) =>
  telegram.notifyManagers(
    `✖️ <b>Клиент отменил заказ № ${labelOf(order)}</b>\n${escapeHtml(order.customer?.fullName)}, ${escapeHtml(formatPhone(order.customer?.phone))}, ${money(order.amount)} сум`
  );

const CLIENT_TEXT = {
  ru: {
    paid: (n) => `Заказ № ${n}: оплата получена. Спасибо!`,
    confirmed: (n) => `Заказ № ${n} подтверждён, собираем.`,
    shipped: (n) => `Заказ № ${n} в пути.`,
    delivered: (n) => `Заказ № ${n} доставлен. Спасибо!`,
    cancelled: (n) => `Заказ № ${n} отменён.`,
    open: "Открыть заказ",
  },
  uz: {
    paid: (n) => `№ ${n} buyurtma: to‘lov qabul qilindi. Rahmat!`,
    confirmed: (n) => `№ ${n} buyurtma tasdiqlandi, yig‘yapmiz.`,
    shipped: (n) => `№ ${n} buyurtma yo‘lda.`,
    delivered: (n) => `№ ${n} buyurtma yetkazildi. Rahmat!`,
    cancelled: (n) => `№ ${n} buyurtma bekor qilindi.`,
    open: "Buyurtmani ochish",
  },
  en: {
    paid: (n) => `Order No. ${n}: payment received. Thank you!`,
    confirmed: (n) => `Order No. ${n} is confirmed, we are packing it.`,
    shipped: (n) => `Order No. ${n} is on its way.`,
    delivered: (n) => `Order No. ${n} is delivered. Thank you!`,
    cancelled: (n) => `Order No. ${n} is cancelled.`,
    open: "Open the order",
  },
};

/** Tell the client in Telegram, if they opened the bot. Never throws. */
async function notifyClient(order, event) {
  try {
    if (!process.env.TELEGRAM_BOT_TOKEN || !CLIENT_TEXT.ru[event]) return;
    const phone = normalizePhone(order.customer?.phone);
    const chats = await TelegramChat.find({ $or: [...(phone ? [{ phone }] : []), { orders: String(order._id) }] }).lean();
    for (const chat of chats) {
      const t = CLIENT_TEXT[chat.locale] || CLIENT_TEXT.ru;
      const link = payments.orderUrl({ ...order.toObject(), locale: chat.locale });
      await telegram.send(chat.chatId, `${t[event](labelOf(order))}\n<a href="${link}">${t.open}</a>`).catch((e) => console.error("[TELEGRAM]", e.message));
    }
  } catch (e) {
    console.error("[TELEGRAM]", e.message);
  }
}

module.exports = {
  minOrder,
  quote,
  quoteView,
  createOrder,
  assertFiscal,
  statusOf,
  isPaid,
  canPay,
  canCancel,
  labelOf,
  viewOrder,
  findForVisitor,
  setStatus,
  markPaid,
  markRefunded,
  notifyNew,
  notifyClient,
  notifyCancelledByClient,
  STATUS_RU,
  PROVIDER_RU,
};
