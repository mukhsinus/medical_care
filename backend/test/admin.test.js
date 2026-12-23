const assert = require("node:assert/strict");
const h = require("./helper");
const test = h.suite();
const { call, order, contact, lines, telegram } = h;
const Order = require("../models/Order");
const Stock = require("../models/Stock");
const User = require("../models/User");
const BotChannel = require("../models/BotChannel");
const BotAdmin = require("../models/BotAdmin");
const { onUpdate } = require("../bot/handlers");

let token;
const api = (method, path, body) => call(method, `/api/admin${path}`, body, { token });

test("only an admin gets in", async () => {
  token = await h.admin();
  const user = (await call("POST", "/api/auth/signup", { name: "Клиент", phone: "901000001", password: "secret1" })).data;
  for (const path of ["/orders", "/stock/table", "/users", "/company", "/telegram"]) {
    assert.equal((await call("GET", `/api/admin${path}`)).status, 401, path);
    assert.equal((await call("GET", `/api/admin${path}`, null, { token: user.accessToken })).status, 403, path);
    assert.equal((await api("GET", path)).status, 200, path);
  }
  const text = JSON.stringify((await api("GET", "/users")).data);
  assert.equal(/password|resetPassword/.test(text), false);
});

test("the stock table is filled in at once", async () => {
  const before = (await api("GET", "/stock/table")).data.rows;
  assert.equal(before.length, 481);
  assert.deepEqual(before.find((r) => r.id === "24|20g|"), { id: "24|20g|", name: "Внутривенный катетер, 20G", section: "iv", unit: "pcs", catalogPrice: 3100, price: null, quantity: null, isAvailable: true, fiscal: true });
  const saved = await api("PUT", "/stock/bulk", { rows: [
    { id: "24|20g|", quantity: 1000 },
    { id: "24|18g|", price: 2900 },
    { id: "24|16g|", isAvailable: false },
    { id: "24|22g|", quantity: -1 },
    { id: "24|99g|", quantity: 1 },
    { id: "157||", quantity: 7, price: 105000 },
  ] });
  assert.equal(saved.data.saved, 4);
  assert.deepEqual(saved.data.problems.map((p) => p.id), ["24|22g|", "24|99g|"]);
  const row = Object.fromEntries((await api("GET", "/stock/table")).data.rows.map((r) => [r.id, r]));
  assert.deepEqual([row["24|20g|"].quantity, row["24|18g|"].price, row["24|18g|"].quantity, row["24|16g|"].isAvailable, row["157||"].price], [1000, 2900, 0, false, null]);
  assert.equal((await api("PUT", "/stock/bulk", { rows: [{ id: "24|20g|", quantity: 500 }] })).data.saved, 1);
  assert.equal(await Stock.countDocuments({ productId: 24, size: "variants.sizes.20g" }), 1, "the same record, not a second one");
  assert.deepEqual((await call("GET", "/api/stock/public")).data.items["24|20g|"], { q: 500 });
});

test("an order goes its way, the stock follows", async () => {
  const { order: o } = await order({ contact: { ...contact, phone: "901000002", company: "Клиника «Шифо»" } });
  assert.equal(o.items[0].toOrder, false);
  const left = async () => (await Stock.findOne({ productId: 24, size: "variants.sizes.20g" })).quantity;
  const set = (body) => api("PATCH", `/orders/${o.id}`, body);

  let r = (await set({ status: "confirmed", managerNote: "позвонить в 10" })).data.order;
  assert.deepEqual([r.status, r.managerNote, r.items[0].deducted, await left()], ["confirmed", "позвонить в 10", 300, 200]);
  await set({ status: "shipped" });
  assert.equal(await left(), 200, "taken once");
  r = (await set({ paid: true })).data.order;
  assert.deepEqual([r.payment.status, r.payment.provider], ["completed", "invoice"]);
  assert.equal(await left(), 200);
  r = (await set({ paid: false })).data.order;
  assert.equal(r.payment.status, "pending");
  r = (await set({ status: "cancelled" })).data.order;
  assert.deepEqual([r.status, r.stockDeducted, await left()], ["cancelled", false, 500]);
  assert.deepEqual(r.history.map((x) => x.status), ["new", "confirmed", "shipped", "paid", "unpaid", "cancelled"]);
  assert.deepEqual([...new Set(r.history.slice(1).map((x) => x.by))], ["manager"], "the team sees who did it");
  assert.equal((await set({ status: "eaten" })).data.code, "BAD_STATUS");
  assert.equal((await api("GET", "/orders/zzz")).status, 404);

  // the client sees the way too, without notes for the team
  const seen = (await call("GET", `/api/orders/${o.id}?k=${o.key}`)).data.order;
  assert.equal(seen.status, "cancelled");
  assert.equal(JSON.stringify(seen).includes("позвонить"), false);
});

test("orders are found by number, phone, name and company", async () => {
  await Order.create({ items: [{ productId: "1", name: "Старый товар", quantity: 1, price: 5 }], amount: 5, paymentStatus: "pending", customer: { fullName: "Из старых", phone: "+998 90 777 66 55" } });
  await Order.create({ items: [{ productId: "1", name: "Старый товар", quantity: 1, price: 5 }], amount: 5, paymentStatus: "completed", customer: { fullName: "Из старых", phone: "+998907776655" } });
  const { order: o } = await order({ contact: { ...contact, name: "Зухра (склад)", phone: "901000003", company: "Лаб+" } });
  const find = async (q, status = "") => (await api("GET", `/orders?q=${encodeURIComponent(q)}&status=${status}`)).data;
  assert.deepEqual((await find(o.number)).orders.map((x) => x.id), [o.id]);
  assert.deepEqual((await find("90 100-00-03")).orders.map((x) => x.id), [o.id]);
  assert.deepEqual((await find("(склад)")).orders.map((x) => x.id), [o.id]);
  assert.deepEqual((await find("лаб+")).orders.map((x) => x.id), [o.id]);
  assert.equal((await find("907776655")).orders.length, 2);
  const all = await find("");
  assert.deepEqual([all.counts.unfinished, all.counts.confirmed, all.counts.new, all.counts.cancelled], [1, 1, 1, 1]);
  assert.equal((await find("", "unfinished")).orders[0].status, "unfinished");
  assert.equal((await find("", "confirmed")).orders[0].status, "confirmed");
});

test("goods of an order from the old site leave the shelf once", async () => {
  await Stock.create({ productId: 58, productName: "Товар без размеров", quantity: 100 });
  const left = async () => (await Stock.findOne({ productId: 58 })).quantity;
  const make = (paymentStatus) =>
    Order.create({ items: [{ productId: "58-nosize-nocolor", name: "Товар", quantity: 20, price: 30000 }], amount: 600000, paymentProvider: "payme", paymentStatus });
  // paid there: the old server has taken them already
  const paid = await make("completed");
  assert.equal((await api("PATCH", `/orders/${paid._id}`, { status: "shipped" })).data.order.status, "shipped");
  assert.equal((await api("PATCH", `/orders/${paid._id}`, { status: "delivered" })).data.order.status, "delivered");
  assert.equal(await left(), 100);
  // left unpaid there, agreed on the phone later
  const open = await make("pending");
  assert.equal((await api("PATCH", `/orders/${open._id}`, { status: "confirmed" })).data.order.items[0].deducted, 20);
  assert.equal(await left(), 80);
});

test("clients: edit, a login link, protection from locking oneself out", async () => {
  const u = (await call("POST", "/api/auth/signup", { name: "Гульнора", phone: "901000004", password: "secret1" })).data.user;
  assert.equal((await api("GET", "/users?q=гульн")).data.users.length, 1);
  assert.equal((await api("PUT", `/users/${u.id}`, { phone: "90 100 00 05", company: "x" })).data.user.phone, "+998901000005");
  assert.equal((await api("PUT", `/users/${u.id}`, { phone: "5" })).data.code, "BAD_PHONE");
  const busy = (await call("POST", "/api/auth/signup", { name: "Соседка", phone: "901000006", password: "secret1", email: "busy@test.uz" })).data.user;
  assert.equal((await api("PUT", `/users/${u.id}`, { phone: "901000006" })).data.code, "PHONE_TAKEN");
  assert.equal((await api("PUT", `/users/${u.id}`, { email: "busy@test.uz" })).data.code, "EMAIL_TAKEN");
  assert.equal((await api("DELETE", `/users/${busy.id}`)).status, 200);
  const { url } = (await api("POST", `/users/${u.id}/login-link`, { locale: "uz" })).data;
  const link = new URL(url);
  assert.equal(link.pathname, "/uz/reset-password");
  const opened = await call("POST", "/api/auth/link", { id: link.searchParams.get("id"), token: link.searchParams.get("token") });
  assert.equal(opened.data.user.name, "Гульнора");
  const me = await User.findOne({ role: "admin" });
  assert.equal((await api("DELETE", `/users/${me._id}`)).status, 400);
  assert.equal((await api("PUT", `/users/${me._id}`, { role: "user" })).data.code, "OWN_ROLE");
  const card = (await api("GET", `/users/${u.id}`)).data;
  assert.deepEqual([card.summary.totalOrders, card.orders.length], [0, 0]);
  assert.equal((await api("DELETE", `/users/${u.id}`)).status, 200);
  assert.equal((await call("GET", "/api/user/me", null, { token: opened.data.accessToken })).status, 401);
});

test("company details turn the request into an invoice", async () => {
  const invoice = async () => (await call("GET", "/api/shop/config")).data.invoice;
  assert.equal((await api("GET", "/company")).data.complete, false);
  assert.equal(await invoice(), false);
  const saved = await api("PUT", "/company", { name: "ООО «Медикер»", inn: "300000000", bank: "Банк", account: "20208000", mfo: "00873", office: "Ташкент, ул. Пробная, 1", extra: "x" });
  assert.equal(saved.data.complete, true);
  assert.equal(saved.data.company.extra, undefined);
  assert.equal(await invoice(), true);
  const { data: shown } = await call("GET", "/api/shop/config");
  assert.deepEqual([shown.company, shown.office], [{ name: "ООО «Медикер»", inn: "300000000", address: "" }, "Ташкент, ул. Пробная, 1"]);
  assert.equal(JSON.stringify(shown).includes("20208000"), false, "the account number is not for everybody");
  const { order: o } = await order({ contact: { ...contact, phone: "901000006" } });
  const pdf = await call("GET", `/api/orders/${o.id}/invoice.pdf?k=${o.key}`);
  assert.match(decodeURIComponent(pdf.headers.get("content-disposition")), /Счёт на оплату/);
});

test("managers use the bot, other people cannot", async () => {
  const say = (from, chat, text) => onUpdate({ message: { chat, from: { id: from }, text } });
  const group = { id: -300, type: "supergroup", title: "Склад" };
  await say(5, group, "/setgroup");
  await say(5, { id: 5, type: "private" }, "/orders");
  assert.equal(await BotChannel.countDocuments({ chatId: "-300" }), 0);
  assert.equal(telegram.to(5).some((t) => /901000/.test(t.replace(/\D/g, ""))), false);

  // a stranger adds the bot to a group: orders do not go there
  await onUpdate({ my_chat_member: { chat: group, from: { id: 5 }, new_chat_member: { status: "member" } } });
  assert.equal(await BotChannel.countDocuments({ chatId: "-300" }), 0);
  await BotAdmin.create({ username: "aziz", telegramId: "6" });
  await say(6, group, "/setgroup@medicare_test_bot");
  assert.equal(await BotChannel.countDocuments({ chatId: "-300" }), 1);
  await say(6, group, "/orders");
  assert.match(telegram.to(-300).at(-1), /№ \d{4}/);
  await say(1157064, { id: 1157064, type: "private" }, "/status");
  assert.match(telegram.to(1157064).at(-1), /Ждут ответа/);
  await onUpdate({ callback_query: { id: "1", data: "orders:1", from: { id: 6 }, message: { chat: group, message_id: 3 } } });
  assert.deepEqual(telegram.calls.slice(-2).map((c) => c.method), ["editMessageText", "answerCallbackQuery"]);

  // a new order reaches the group; the group turned into a supergroup with another id
  telegram.clear();
  await order({ items: lines, contact: { ...contact, phone: "901000007" } });
  await h.until(() => telegram.to(-300).length);
  await onUpdate({ my_chat_member: { chat: group, from: { id: 6 }, new_chat_member: { status: "kicked" } } });
  assert.equal(await BotChannel.countDocuments({ chatId: "-300" }), 0);
});
