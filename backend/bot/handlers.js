const BotAdmin = require("../models/BotAdmin");
const BotChannel = require("../models/BotChannel");
const LoginRequest = require("../models/LoginRequest");
const TelegramChat = require("../models/TelegramChat");
const Order = require("../models/Order");
const User = require("../models/User");
const login = require("../lib/login");
const orders = require("../lib/orders");
const payments = require("../lib/payments");
const telegram = require("../lib/telegram");
const { siteUrl } = require("../lib/env");
const { normalizePhone, formatPhone } = require("../lib/phone");
const { escapeHtml, money, tashkent } = require("../lib/text");

/** People who manage the bot. More ids can be added in TELEGRAM_OWNER_IDS, with commas. */
const OWNER_IDS = new Set(["1157064", "5532256714", "370255715"]);
const isManager = async (from) => {
  const id = String(from?.id || "");
  if (!id) return false;
  if (OWNER_IDS.has(id) || (process.env.TELEGRAM_OWNER_IDS || "").split(",").map((s) => s.trim()).includes(id)) return true;
  return !!(await BotAdmin.exists({ telegramId: id, isActive: true }));
};

const T = {
  ru: {
    hello: (site) => `Здравствуйте! Это бот магазина <b>Medicare</b>.\n\nСюда приходят коды для входа на сайт и новости о ваших заказах.\n\nСобрать заказ: ${site}\nПоговорить с человеком: @medicareuz`,
    ask: (p) => `Чтобы войти на сайт, подтвердите номер <b>${p}</b>.\n\nНажмите кнопку внизу: Telegram передаст нам только ваш номер, и мы сразу пришлём код.`,
    askNews: "Нажмите кнопку внизу, и сюда будут приходить новости о ваших заказах и коды для входа на сайт. Telegram передаст нам только ваш номер.",
    share: "📱 Подтвердить мой номер",
    foreign: "Это чужой контакт. Нажмите кнопку «Подтвердить мой номер» под полем ввода.",
    mismatch: (site, own) => `На сайте вы ввели <b>${site}</b>, а номер этого Telegram: <b>${own}</b>.\n\nВернитесь на сайт и введите номер ${own}.`,
    expired: "Эта ссылка уже не действует. Запросите код на сайте ещё раз.",
    linked: "Номер сохранён. Сюда будут приходить новости о ваших заказах.",
    order: (n, s, sum) => `Заказ № ${n}\n${s}, ${sum} сум\n\nКогда что-то изменится, мы напишем сюда.`,
    noOrder: "Такого заказа нет. Проверьте ссылку.",
    open: "Открыть заказ",
    status: { new: "Принят, скоро позвоним", confirmed: "Подтверждён, собираем", shipped: "В пути", delivered: "Доставлен", cancelled: "Отменён", unfinished: "Не оформлен до конца" },
  },
  uz: {
    hello: (site) => `Assalomu alaykum! Bu <b>Medicare</b> do‘koni boti.\n\nBu yerga saytga kirish kodlari va buyurtmalaringiz haqidagi xabarlar keladi.\n\nBuyurtma yig‘ish: ${site}\nOdam bilan gaplashish: @medicareuz`,
    ask: (p) => `Saytga kirish uchun <b>${p}</b> raqamini tasdiqlang.\n\nPastdagi tugmani bosing: Telegram bizga faqat raqamingizni beradi, kodni darhol yuboramiz.`,
    askNews: "Pastdagi tugmani bosing: buyurtmalaringiz haqidagi xabarlar va saytga kirish kodlari shu yerga keladi. Telegram bizga faqat raqamingizni beradi.",
    share: "📱 Raqamimni tasdiqlash",
    foreign: "Bu boshqa odamning kontakti. Yozish maydoni ostidagi «Raqamimni tasdiqlash» tugmasini bosing.",
    mismatch: (site, own) => `Saytda <b>${site}</b> kiritilgan, bu Telegram raqami esa <b>${own}</b>.\n\nSaytga qayting va ${own} raqamini kiriting.`,
    expired: "Bu havola endi ishlamaydi. Saytda kodni qaytadan so‘rang.",
    linked: "Raqam saqlandi. Buyurtmalaringiz haqidagi xabarlar shu yerga keladi.",
    order: (n, s, sum) => `№ ${n} buyurtma\n${s}, ${sum} so‘m\n\nBiror narsa o‘zgarsa, shu yerga yozamiz.`,
    noOrder: "Bunday buyurtma yo‘q. Havolani tekshiring.",
    open: "Buyurtmani ochish",
    status: { new: "Qabul qilindi, tez orada qo‘ng‘iroq qilamiz", confirmed: "Tasdiqlandi, yig‘yapmiz", shipped: "Yo‘lda", delivered: "Yetkazildi", cancelled: "Bekor qilindi", unfinished: "Oxirigacha rasmiylashtirilmagan" },
  },
  en: {
    hello: (site) => `Hello! This is the <b>Medicare</b> shop bot.\n\nLogin codes and news about your orders come here.\n\nBuild an order: ${site}\nTalk to a person: @medicareuz`,
    ask: (p) => `To log in, confirm the number <b>${p}</b>.\n\nPress the button below: Telegram gives us only your number, and we send the code at once.`,
    askNews: "Press the button below, and news about your orders and login codes will come here. Telegram gives us only your number.",
    share: "📱 Confirm my number",
    foreign: "This is someone else’s contact. Press “Confirm my number” under the text field.",
    mismatch: (site, own) => `You typed <b>${site}</b> on the site, but the number of this Telegram is <b>${own}</b>.\n\nGo back to the site and type ${own}.`,
    expired: "This link no longer works. Ask for a code on the site again.",
    linked: "The number is saved. News about your orders will come here.",
    order: (n, s, sum) => `Order No. ${n}\n${s}, ${sum} sum\n\nWhen something changes, we will write here.`,
    noOrder: "There is no such order. Check the link.",
    open: "Open the order",
    status: { new: "Received, we will call soon", confirmed: "Confirmed, being packed", shipped: "On its way", delivered: "Delivered", cancelled: "Cancelled", unfinished: "Not completed" },
  },
};

const HELP = `<b>Для менеджеров</b>

/orders: последние заказы
/clients: последние клиенты
/status: сводка
/setgroup: присылать новые заказы в этот чат
/unsetgroup: больше не присылать`;

const localeOf = (from) => {
  const code = String(from?.language_code || "").slice(0, 2);
  return code === "uz" || code === "en" ? code : "ru";
};
const say = (chatId, text, extra) => telegram.send(chatId, text, extra);
const removeKeyboard = { reply_markup: { remove_keyboard: true } };
const shareKeyboard = (t) => ({
  reply_markup: { keyboard: [[{ text: t.share, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
});

/* ---------------------------------------------------------------- clients */

/** Opened from the site: t.me/bot?start=l_<login request> */
async function startLogin(msg, id) {
  const chatId = String(msg.chat.id);
  const request = await LoginRequest.findOne({ _id: id, usedAt: null, expiresAt: { $gt: new Date() } });
  if (!request) return say(chatId, T[localeOf(msg.from)].expired);
  const t = T[request.locale] || T.ru;
  const chat = await TelegramChat.findOne({ chatId });
  if (chat && chat.phone === request.phone) return login.sendCode(request, chatId, removeKeyboard);
  await TelegramChat.updateOne({ chatId }, { $set: { loginRequest: id, locale: request.locale } }, { upsert: true });
  return say(chatId, t.ask(formatPhone(request.phone)), shareKeyboard(t));
}

/** Opened from the account: t.me/bot?start=news_ru */
async function startNews(msg, locale) {
  const chatId = String(msg.chat.id);
  const chat = await TelegramChat.findOneAndUpdate({ chatId }, { $set: { locale } }, { upsert: true, returnDocument: "after" });
  return chat.phone ? say(chatId, T[locale].linked, removeKeyboard) : say(chatId, T[locale].askNews, shareKeyboard(T[locale]));
}

async function gotContact(msg) {
  const chatId = String(msg.chat.id);
  const chat = await TelegramChat.findOne({ chatId });
  const t = T[chat?.locale || localeOf(msg.from)];
  // only one's own contact proves the number: a contact from the address book does not
  if (String(msg.contact.user_id || "") !== String(msg.from.id)) return say(chatId, t.foreign);
  const phone = normalizePhone("+" + String(msg.contact.phone_number).replace(/\D/g, ""));
  if (!phone) return say(chatId, t.foreign);
  await login.linkChat({ chatId, phone, locale: chat?.locale || localeOf(msg.from) });

  const request = chat?.loginRequest
    ? await LoginRequest.findOne({ _id: chat.loginRequest, usedAt: null, expiresAt: { $gt: new Date() } })
    : null;
  await TelegramChat.updateOne({ chatId }, { $unset: { loginRequest: 1 } });
  if (!request) return say(chatId, chat?.loginRequest ? t.expired : t.linked, removeKeyboard);
  if (request.phone !== phone) return say(chatId, t.mismatch(formatPhone(request.phone), formatPhone(phone)), removeKeyboard);
  return login.sendCode(request, chatId, removeKeyboard);
}

/** Opened from the order page: t.me/bot?start=o_<order id>_<order key> */
async function startOrder(msg, id, key) {
  const chatId = String(msg.chat.id);
  const locale = localeOf(msg.from);
  let order;
  try {
    order = await orders.findForVisitor(id, { key });
  } catch {
    return say(chatId, T[locale].noOrder);
  }
  const lang = order.locale || locale;
  await TelegramChat.updateOne({ chatId }, { $addToSet: { orders: id }, $setOnInsert: { locale: lang } }, { upsert: true });
  const t = T[lang];
  return say(chatId, t.order(orders.labelOf(order), t.status[orders.statusOf(order)], money(order.amount)), {
    reply_markup: { inline_keyboard: [[{ text: t.open, url: payments.orderUrl(order) }]] },
  });
}

/* ---------------------------------------------------------------- managers */

const PAGE = 8;
const pager = (name, page, more) => ({
  inline_keyboard: [
    [
      ...(page > 0 ? [{ text: "← новее", callback_data: `${name}:${page - 1}` }] : []),
      ...(more ? [{ text: "раньше →", callback_data: `${name}:${page + 1}` }] : []),
    ],
  ].filter((row) => row.length),
});

async function listOrders(page) {
  const rows = await Order.find().sort({ createdAt: -1 }).skip(page * PAGE).limit(PAGE + 1);
  if (!rows.length) return ["Заказов пока нет", {}];
  const text = rows.slice(0, PAGE).map((o) => {
    const { date, time } = tashkent(o.createdAt || o.date);
    const c = o.customer || {};
    return [
      `<a href="${siteUrl()}/admin/orders/${o._id}">№ ${orders.labelOf(o)}</a>, ${date} ${time}`,
      `${orders.STATUS_RU[orders.statusOf(o)]}, ${money(o.amount)} сум${orders.isPaid(o) ? ", оплачен ✅" : ""}`,
      `${escapeHtml(c.fullName || "Без имени")}, ${escapeHtml(formatPhone(c.phone))}`,
    ].join("\n");
  });
  return [`<b>Заказы</b>\n\n${text.join("\n\n")}`, { reply_markup: pager("orders", page, rows.length > PAGE) }];
}

async function listClients(page) {
  const rows = await User.find().sort({ createdAt: -1 }).skip(page * PAGE).limit(PAGE + 1).lean();
  if (!rows.length) return ["Клиентов пока нет", {}];
  const text = rows.slice(0, PAGE).map((u) => `${escapeHtml(u.name)}, ${escapeHtml(formatPhone(u.phone))}${u.company ? `, ${escapeHtml(u.company)}` : ""}`);
  return [`<b>Клиенты</b>\n\n${text.join("\n")}`, { reply_markup: pager("clients", page, rows.length > PAGE) }];
}

async function summary() {
  const now = Date.now();
  const midnight = new Date(Math.floor((now + 5 * 3600e3) / 864e5) * 864e5 - 5 * 3600e3); // in Tashkent
  const month = new Date(now - 30 * 864e5);
  const [waiting, today, paid, clients] = await Promise.all([
    Order.countDocuments({ status: "new" }),
    Order.countDocuments({ createdAt: { $gte: midnight } }),
    Order.countDocuments({ paymentStatus: "completed", createdAt: { $gte: month } }),
    User.countDocuments(),
  ]);
  return `<b>Сводка</b>\n\nЖдут ответа: <b>${waiting}</b>\nЗаказов сегодня: ${today}\nОплачено за 30 дней: ${paid}\nКлиентов: ${clients}`;
}

const LISTS = { orders: listOrders, clients: listClients };

const subscribe = (chat) =>
  BotChannel.updateOne(
    { chatId: String(chat.id) },
    { $set: { type: chat.type, title: chat.title || chat.username || chat.first_name || "Чат" } },
    { upsert: true }
  );

async function managerCommand(msg, command) {
  const chatId = msg.chat.id;
  if (command === "help") return say(chatId, HELP);
  if (command === "status") return say(chatId, await summary());
  if (LISTS[command]) return say(chatId, ...(await LISTS[command](0)));
  if (command === "setgroup") {
    await subscribe(msg.chat);
    return say(chatId, "✅ Новые заказы будут приходить сюда.");
  }
  if (command === "unsetgroup") {
    const gone = await BotChannel.findOneAndDelete({ chatId: String(chatId) });
    return say(chatId, gone ? "Новые заказы сюда больше не приходят." : "Этот чат и не был подписан.");
  }
  return null;
}

/* ---------------------------------------------------------------- router */

async function onMessage(msg) {
  const isPrivate = msg.chat.type === "private";
  if (msg.contact && isPrivate) return gotContact(msg);
  const text = String(msg.text || "").trim();
  const m = /^\/([a-z]+)(?:@\w+)?(?:\s+(\S+))?/i.exec(text);
  const command = m && m[1].toLowerCase();
  const manager = command || isPrivate ? await isManager(msg.from) : false;

  if (command === "start" && isPrivate) {
    const payload = m[2] || "";
    if (/^l_[\w-]{10,40}$/.test(payload)) return startLogin(msg, payload.slice(2));
    const news = /^news_(ru|uz|en)$/.exec(payload);
    if (news) return startNews(msg, news[1]);
    const order = /^o_([a-f0-9]{24})_([\w-]{10,40})$/i.exec(payload);
    if (order) return startOrder(msg, order[1], order[2]);
  }
  if (command && command !== "start" && manager) return managerCommand(msg, command);
  if (!isPrivate) return null; // in groups the bot only reports orders
  const locale = (await TelegramChat.findOne({ chatId: String(msg.chat.id) }).lean())?.locale || localeOf(msg.from);
  await say(msg.chat.id, T[locale].hello(siteUrl()));
  if (manager && command === "start") await say(msg.chat.id, HELP);
  return null;
}

async function onCallback(q) {
  const [name, page] = String(q.data || "").split(":");
  if (LISTS[name] && q.message && (await isManager(q.from))) {
    const [text, extra] = await LISTS[name](Math.max(0, Number(page) || 0));
    await telegram.call("editMessageText", {
      chat_id: q.message.chat.id,
      message_id: q.message.message_id,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...extra,
    });
  }
  await telegram.call("answerCallbackQuery", { callback_query_id: q.id });
}

/**
 * Orders hold names, phones and addresses, so a group gets them only when a manager
 * added the bot there. Anybody else can add the bot too, and will receive nothing.
 */
async function onMembership({ chat, from, new_chat_member: member }) {
  if (chat.type === "private") return;
  if (["left", "kicked"].includes(member.status)) {
    await BotChannel.deleteOne({ chatId: String(chat.id) });
    return;
  }
  if (!["member", "administrator"].includes(member.status) || (await BotChannel.exists({ chatId: String(chat.id) }))) return;
  if (await isManager(from)) {
    await subscribe(chat);
    await say(chat.id, "Здравствуйте! Новые заказы с сайта будут приходить в эту группу.\nКоманды: /help").catch(() => {});
  } else {
    await say(chat.id, "Здравствуйте! Чтобы сюда приходили заказы, менеджер магазина должен отправить /setgroup").catch(() => {});
  }
}

async function onUpdate(update) {
  if (update.message) await onMessage(update.message);
  else if (update.callback_query) await onCallback(update.callback_query);
  else if (update.my_chat_member) await onMembership(update.my_chat_member);
}

module.exports = { onUpdate, OWNER_IDS };
