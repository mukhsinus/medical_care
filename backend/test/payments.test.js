const assert = require("node:assert/strict");
const crypto = require("crypto");
const h = require("./helper");
const test = h.suite();
const { call, order, contact, telegram } = h;
const Order = require("../models/Order");
const Stock = require("../models/Stock");
const BotChannel = require("../models/BotChannel");

let phone = 901000000;
/** A new saved order that nobody has paid yet. */
const fresh = async (payment = "payme") => (await order({ payment, contact: { ...contact, phone: String(++phone) } })).order;
const inDb = (o) => Order.findById(o.id);
const statusOf = async (o) => (await inDb(o)).paymentStatus;
const TIYIN = 93_000_000;

/* ---------------------------------------------------------------- Payme */

const basic = (login, password) => ({ Authorization: "Basic " + Buffer.from(`${login}:${password}`).toString("base64") });
const rpc = async (method, params, headers = basic("Paycom", "payme-key")) => {
  const r = await call("POST", "/api/paycom/webhook", { jsonrpc: "2.0", id: 7, method, params }, { headers });
  assert.equal(r.status, 200, "Payme always gets 200");
  assert.equal(r.data.id, 7);
  return r.data;
};
const pay = (o, amount = TIYIN) => ({ amount, account: { order_id: o.id } });
const tx = () => crypto.randomBytes(12).toString("hex");
const code = (r) => r.error && r.error.code;

test("Payme: strangers are refused", async () => {
  const o = await fresh();
  assert.equal(code(await rpc("CheckPerformTransaction", pay(o), {})), -32504);
  assert.equal(code(await rpc("CheckPerformTransaction", pay(o), basic("Paycom", "wrong"))), -32504);
  const key = process.env.PAYCOM_MERCHANT_KEY;
  delete process.env.PAYCOM_MERCHANT_KEY;
  assert.equal(code(await rpc("CheckPerformTransaction", pay(o), basic("Paycom", ""))), -32504, "no key set: nobody comes in");
  process.env.PAYCOM_MERCHANT_KEY = key;
  assert.equal(code(await rpc("Hack", {})), -32601);
  assert.equal(code(await rpc("constructor", {})), -32601);
  assert.equal(code(await rpc("CheckPerformTransaction")), -32600);
  const broken = await fetch(h.base() + "/api/paycom/webhook", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
  assert.deepEqual([broken.status, (await broken.json()).error.code], [200, -32700]);
});

test("Payme: a payment from start to end", async () => {
  await BotChannel.create({ chatId: "-200", type: "group" });
  await Stock.create({ productId: 24, productName: "Катетер", size: "variants.sizes.20g", quantity: 250 });
  const o = await fresh();
  const check = await rpc("CheckPerformTransaction", pay(o));
  assert.equal(check.result.allow, true);
  assert.deepEqual(check.result.detail.items, [{ title: "Внутривенный катетер, 20G", price: 310000, count: 300, code: "09018010033000000", package_code: check.result.detail.items[0].package_code, vat_percent: 12 }]);
  assert.equal(code(await rpc("CheckPerformTransaction", pay(o, 1))), -31001);
  assert.equal(code(await rpc("CheckPerformTransaction", pay({ id: tx() }))), -31050);
  assert.equal(code(await rpc("CheckPerformTransaction", { amount: 1, account: { order_id: "'; drop" } })), -31050);
  assert.equal((await rpc("CheckPerformTransaction", { amount: TIYIN, account: { order_id: o.number } })).result.allow, true, "a number typed by hand");

  const id = tx();
  const time = Date.now();
  const made = await rpc("CreateTransaction", { id, time, ...pay(o) });
  assert.deepEqual(made.result, { create_time: time, transaction: id, state: 1 });
  assert.deepEqual((await rpc("CreateTransaction", { id, time, ...pay(o) })).result, made.result, "the same call again");
  assert.equal(code(await rpc("CreateTransaction", { id: tx(), time, ...pay(o) })), -31052, "a second payment for the same order");
  assert.equal((await rpc("CheckTransaction", { id })).result.state, 1);
  assert.equal((await call("POST", `/api/orders/${o.id}/cancel`, { k: o.key })).data.code, "CANNOT_CANCEL", "not while money is on its way");

  const done = await rpc("PerformTransaction", { id });
  assert.equal(done.result.state, 2);
  assert.deepEqual((await rpc("PerformTransaction", { id })).result, done.result, "the same call again");
  const saved = await inDb(o);
  assert.deepEqual([saved.paymentStatus, saved.status, saved.items[0].deducted, saved.stockDeducted], ["completed", "new", 250, true]);
  assert.equal((await Stock.findOne({ productId: 24 })).quantity, 0);
  assert.equal(code(await rpc("CheckPerformTransaction", pay(o))), -31051);
  const text = await h.until(() => telegram.to("-200").find((t) => /Оплачен/.test(t)));
  assert.match(text, new RegExp(`№ ${o.number}`));
  assert.equal(telegram.to("-200").filter((t) => /Оплачен/.test(t)).length, 1, "managers are told once");

  await rpc("SetFiscalData", { id, type: "PERFORM", fiscal_data: { receipt_id: 1, qr_code_url: "https://ofd.soliq.uz/check?x" } });
  const seen = (await call("GET", `/api/orders/${o.id}?k=${o.key}`)).data.order;
  assert.deepEqual([seen.payment.status, seen.payment.canPay, seen.payment.receipt], ["completed", false, "https://ofd.soliq.uz/check?x"]);

  const statement = (await rpc("GetStatement", { from: time - 1000, to: Date.now() })).result.transactions;
  const mine = statement.find((t) => t.id === id);
  assert.deepEqual([mine.amount, mine.state, mine.account.order_id, mine.create_time], [TIYIN, 2, o.id, time]);

  const back = await rpc("CancelTransaction", { id, reason: 5 });
  assert.equal(back.result.state, -2);
  assert.deepEqual((await rpc("CancelTransaction", { id, reason: 5 })).result, back.result);
  const refunded = await inDb(o);
  assert.deepEqual([refunded.paymentStatus, refunded.status, refunded.stockDeducted], ["refunded", "cancelled", false]);
  assert.equal((await Stock.findOne({ productId: 24 })).quantity, 250, "goods are back on the shelf");
  const checked = (await rpc("CheckTransaction", { id })).result;
  assert.deepEqual([checked.state, checked.reason, checked.perform_time > 0, checked.cancel_time > 0], [-2, 5, true, true]);
});

test("Payme: a payment that was given up does not block the order", async () => {
  const o = await fresh();
  const first = tx();
  await rpc("CreateTransaction", { id: first, time: Date.now(), ...pay(o) });
  assert.equal((await rpc("CancelTransaction", { id: first, reason: 3 })).result.state, -1);
  assert.equal(await statusOf(o), "pending");
  assert.equal(code(await rpc("PerformTransaction", { id: first })), -31008);
  assert.equal(code(await rpc("CreateTransaction", { id: first, time: Date.now(), ...pay(o) })), -31008);
  const old = (await rpc("CheckTransaction", { id: first })).result;
  assert.deepEqual([old.state, old.reason], [-1, 3]);

  const second = tx();
  await rpc("CreateTransaction", { id: second, time: Date.now(), ...pay(o) });
  assert.equal((await rpc("PerformTransaction", { id: second })).result.state, 2);
  const ids = (await rpc("GetStatement", { from: Date.now() - 60_000, to: Date.now() + 1000 })).result.transactions.filter((t) => t.account.order_id === o.id);
  assert.deepEqual(ids.map((t) => [t.id, t.state]).sort(), [[first, -1], [second, 2]].sort());
  for (const method of ["PerformTransaction", "CancelTransaction", "CheckTransaction"]) assert.equal(code(await rpc(method, { id: "none" })), -31003);
});

test("Payme: twelve hours and the transaction is dead", async () => {
  const o = await fresh();
  const id = tx();
  await rpc("CreateTransaction", { id, time: Date.now() - 12 * 3600e3 - 1000, ...pay(o) });
  assert.equal(code(await rpc("PerformTransaction", { id })), -31008);
  const r = (await rpc("CheckTransaction", { id })).result;
  assert.deepEqual([r.state, r.reason], [-1, 4]);
  assert.equal(await statusOf(o), "pending");
});

test("Payme: a payment opened on the old site can be finished", async () => {
  const id = tx();
  const old = await Order.create({ items: [{ productId: "24-variants.sizes.20g-nocolor", name: "Катетер", quantity: 1, price: 600000 }], amount: 600000, paymentProvider: "payme", paymentStatus: "processing", providerTransactionId: id, meta: { paycomCreatedAt: new Date(), paycomTime: Date.now() } });
  assert.equal((await rpc("PerformTransaction", { id })).result.state, 2);
  const saved = await Order.findById(old._id);
  assert.deepEqual([saved.paymentStatus, saved.status], ["completed", "new"]);
});

/* ---------------------------------------------------------------- Click */

const click = async (o, action, extra = {}, secret = "click-key") => {
  const p = { click_trans_id: "555", service_id: "77", click_paydoc_id: "1", merchant_trans_id: o.id, amount: "930000.00", action: String(action), error: "0", error_note: "", sign_time: "2026-12-23 10:00:00", ...extra };
  const prepared = action === 1 ? p.merchant_prepare_id ?? "" : "";
  p.sign_string = crypto.createHash("md5").update([p.click_trans_id, p.service_id, secret, p.merchant_trans_id, prepared, p.amount, p.action, p.sign_time].join("")).digest("hex");
  return (await call("POST", "/api/payments/click/callback", p, { form: true })).data;
};

test("Click: a payment from start to end", async () => {
  const o = await fresh("click");
  assert.equal((await click(o, 0, {}, "wrong")).error, -1);
  assert.equal((await click(o, 0, { amount: "1.00" })).error, -2);
  assert.equal((await click(o, 7)).error, -3);
  assert.equal((await click({ id: tx() }, 0)).error, -5);
  const prepared = await click(o, 0);
  assert.deepEqual([prepared.error, prepared.merchant_prepare_id, prepared.click_trans_id], [0, Number(o.number), "555"]);
  assert.equal((await click(o, 1, { merchant_prepare_id: "1" })).error, -6);
  assert.equal((await click(o, 1, { merchant_prepare_id: o.number, amount: "5.00" })).error, -2);
  assert.equal(await statusOf(o), "pending");
  const done = await click(o, 1, { merchant_prepare_id: o.number });
  assert.deepEqual([done.error, done.merchant_confirm_id], [0, Number(o.number)]);
  assert.equal(await statusOf(o), "completed");
  assert.equal((await click(o, 1, { merchant_prepare_id: o.number })).error, 0, "the same message again");
  assert.equal((await click(o, 1, { merchant_prepare_id: o.number, click_trans_id: "556" })).error, -4);
  assert.equal((await click(o, 0)).error, -4);
});

test("Click: no money, the order can be paid again", async () => {
  const o = await fresh("click");
  await click(o, 0);
  assert.equal((await click(o, 1, { merchant_prepare_id: o.number, error: "-5017" })).error, -9);
  assert.equal(await statusOf(o), "pending");
  // Payme has an open transaction, but Click brings the money first
  const id = tx();
  await rpc("CreateTransaction", { id, time: Date.now(), ...pay(o) });
  assert.equal((await click(o, 1, { merchant_prepare_id: o.number })).error, 0);
  assert.equal(code(await rpc("PerformTransaction", { id })), -31008, "the order is not paid twice");
  assert.equal((await inDb(o)).paymentProvider, "click");
});

/* ---------------------------------------------------------------- Uzum */

const uzum = async (name, body, headers = basic("uzum", "uzum-key")) => call("POST", `/api/uzum/${name}`, { serviceId: 501, timestamp: Date.now(), ...body }, { headers });
const acc = (o) => ({ account: { value: o.id } });

test("Uzum: a payment from start to end", async () => {
  const o = await fresh("uzum");
  assert.deepEqual([(await uzum("check", { params: acc(o) }, {})).data.errorCode, (await uzum("check", { params: acc(o) }, basic("uzum", "no"))).data.errorCode], ["10001", "10001"]);
  assert.equal((await uzum("check", { serviceId: 1, params: acc(o) })).data.errorCode, "10006");
  assert.equal((await uzum("check", {})).data.errorCode, "10005");
  assert.equal((await uzum("check", { params: acc({ id: tx() }) })).data.errorCode, "10007");
  const ok = await uzum("check", { params: acc(o) });
  assert.deepEqual([ok.status, ok.data.status, ok.data.data.account.value], [200, "OK", o.id]);
  const transId = crypto.randomUUID();
  assert.equal((await uzum("create", { transId, params: acc(o), amount: 5 })).data.errorCode, "10011");
  const made = await uzum("create", { transId, params: acc(o), amount: TIYIN });
  assert.deepEqual([made.data.status, made.data.transId, made.data.amount], ["CREATED", transId, TIYIN]);
  assert.equal((await uzum("create", { transId, params: acc(o), amount: TIYIN })).data.errorCode, "10010");
  assert.equal((await uzum("create", { transId: crypto.randomUUID(), params: acc(o), amount: TIYIN })).data.errorCode, "10008");
  assert.equal((await uzum("confirm", { transId: "none" })).data.errorCode, "10014");
  const done = await uzum("confirm", { transId, paymentSource: "UZCARD", phone: "998901234567" });
  assert.deepEqual([done.data.status, done.data.confirmTime > 0], ["CONFIRMED", true]);
  assert.equal(await statusOf(o), "completed");
  assert.equal((await uzum("confirm", { transId })).data.errorCode, "10016");
  assert.equal((await uzum("status", { transId })).data.status, "CONFIRMED");
  assert.equal((await uzum("check", { params: acc(o) })).data.errorCode, "10008");
  assert.equal((await uzum("reverse", { transId })).data.status, "REVERSED");
  assert.equal(await statusOf(o), "refunded");
  assert.equal((await uzum("reverse", { transId })).data.errorCode, "10018");
  const end = (await uzum("status", { transId })).data;
  assert.deepEqual([end.status, end.transTime > 0, end.confirmTime > 0, end.reverseTime > 0], ["REVERSED", true, true, true]);
});

test("Uzum: an unfinished payment gives way to a new one", async () => {
  const o = await fresh("uzum");
  const first = crypto.randomUUID();
  await uzum("create", { transId: first, params: acc(o), amount: TIYIN });
  await Order.updateOne({ _id: o.id }, { $set: { "meta.uzumCreatedAt": new Date(Date.now() - 31 * 60e3) } });
  assert.equal((await uzum("status", { transId: first })).data.status, "FAILED");
  assert.equal((await uzum("confirm", { transId: first })).data.errorCode, "10015");
  const second = crypto.randomUUID();
  assert.equal((await uzum("create", { transId: second, params: acc(o), amount: TIYIN })).data.status, "CREATED");
  assert.equal((await uzum("reverse", { transId: second })).data.status, "REVERSED");
  assert.equal(await statusOf(o), "pending", "nothing was paid, so the order waits for another try");
  assert.equal((await uzum("create", { transId: crypto.randomUUID(), params: acc(o), amount: TIYIN })).data.status, "CREATED");
});

test("nobody can mark an order as paid without a signature", async () => {
  const o = await fresh("uzum");
  assert.equal((await call("POST", "/api/payments/uzum/callback", { orderId: o.id, status: "SUCCESS" })).status, 404);
  assert.equal((await call("GET", `/mock/pay?provider=payme&order=${o.id}`)).status, 404);
  assert.equal(await statusOf(o), "pending");
});
