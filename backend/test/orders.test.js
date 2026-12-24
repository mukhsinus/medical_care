const assert = require("node:assert/strict");
const h = require("./helper");
const test = h.suite();
const { call, contact, lines, sum, order, telegram } = h;
const Order = require("../models/Order");
const Stock = require("../models/Stock");
const User = require("../models/User");
const BotChannel = require("../models/BotChannel");
const TelegramChat = require("../models/TelegramChat");
const stock = require("../lib/stock");

test("a guest orders without an account and gets one", async () => {
  await BotChannel.create({ chatId: "-100", type: "group", title: "Заказы" });
  const { order: o, account, session, redirectUrl } = await order({ locale: "uz", total: sum(lines) });
  assert.equal(account, "created");
  assert.equal(redirectUrl, null);
  assert.equal(o.total, 300 * 3100);
  assert.equal(o.status, "new");
  assert.equal(o.number, "1001");
  assert.equal(o.locale, "uz");
  assert.deepEqual(o.items[0], { id: "24|20g|", name: "Внутривенный катетер, 20G", unit: "pcs", quantity: 300, price: 3100, toOrder: true });
  assert.equal(o.customer.phone, "+998901234567");

  const me = await call("GET", "/api/user/me", null, { token: session.accessToken });
  assert.equal(me.data.user.name, "Азиза");
  assert.equal(me.data.user.addressText, "Ташкент, Чиланзар 5");
  assert.equal(me.data.user.hasPassword, false);
  const mine = await call("GET", "/api/user/orders", null, { token: session.accessToken });
  assert.deepEqual(mine.data.orders.map((x) => x.id), [o.id]);

  const [text] = await h.until(() => telegram.to("-100").length && telegram.to("-100"));
  assert.match(text, /Новый заказ № 1001/);
  assert.match(text, /Внутривенный катетер, 20G: 300 шт × 3.100 = 930.000 <i>\(под заказ\)/);
  assert.match(text, /\+998 90 123 45 67/);
  assert.match(text, new RegExp(`https://shop.test/admin/orders/${o.id}`));
});

test("a stranger who types a known number sees nothing of its owner", async () => {
  const { order: o, account, session } = await order({ contact: { ...contact, name: "Чужой" } });
  assert.equal(account, "exists");
  assert.equal(session, null);
  assert.equal((await Order.findById(o.id)).userId, undefined);
  assert.equal((await User.findOne({ phone: "+998901234567" })).name, "Азиза");
});

test("one press of the button is one order", async () => {
  const body = { requestId: "press-1", contact: { ...contact, phone: "901112233" } };
  const [a, b] = await Promise.all([order(body), order(body)]);
  const c = await order(body);
  assert.equal(a.order.id, b.order.id);
  assert.equal(a.order.id, c.order.id);
  assert.equal(await Order.countDocuments({ requestId: "press-1" }), 1);
  assert.equal(await User.countDocuments({ phone: "+998901112233" }), 1);
  assert.ok(c.session, "the login is given again if the first answer was lost");
});

test("every order gets its own number, at once and after the counter was lost", async () => {
  const many = await Promise.all(Array.from({ length: 6 }, (_, i) => order({ contact: { ...contact, phone: `9022200${10 + i}` } })));
  assert.equal(new Set(many.map((m) => m.order.number)).size, 6);
  // the database came back from a copy: orders are there, the counter is not
  const last = Math.max(...many.map((m) => Number(m.order.number)));
  await h.mongoose.model("Counter").deleteMany({});
  assert.equal((await order({ contact: { ...contact, phone: "902220099" } })).order.number, String(last + 1));
  assert.equal((await order({ contact: { ...contact, phone: "902220099" } })).order.number, String(last + 2));
});

test("the server counts prices, the minimum and refuses what it does not know", async () => {
  const post = (extra) => call("POST", "/api/orders", { items: lines, contact, ...extra });
  let r = await post({ items: [{ productId: 24, size: "20g", quantity: 10, price: 1_000_000 }] });
  assert.deepEqual([r.status, r.data.code, r.data.min, r.data.total], [400, "MIN_ORDER", 500000, 31000]);
  r = await post({ total: 5 });
  assert.deepEqual([r.status, r.data.code, r.data.quote.total], [409, "PRICE_CHANGED", 930000]);
  r = await post({ items: [...lines, { productId: 24, size: "77g", quantity: 1 }] });
  assert.deepEqual([r.status, r.data.code, r.data.items.length], [409, "UNKNOWN_ITEM", 1]);
  for (const quantity of [0, -5, 1.5, "x", 1e9]) {
    r = await post({ items: [{ productId: 24, size: "20g", quantity }] });
    assert.equal(r.data.code, "BAD_QUANTITY", String(quantity));
  }
  assert.equal((await post({ items: [] })).data.code, "EMPTY");
  assert.equal((await post({ contact: { ...contact, name: " " } })).data.code, "NEED_NAME");
  assert.equal((await post({ contact: { ...contact, phone: "12" } })).data.code, "BAD_PHONE");
  assert.equal((await post({ contact: { ...contact, address: "" } })).data.code, "NEED_ADDRESS");
  assert.equal((await post({ payment: "bitcoin" })).data.code, "PAYMENT_OFF");
  // a needle without a fiscal code can be bought, but not paid by card
  const needle = [{ productId: 13, size: "27g", quantity: 2000 }];
  assert.equal((await post({ items: needle, payment: "payme" })).data.code, "NO_FISCAL_CODE");
  assert.equal((await post({ items: needle, payment: "invoice" })).status, 201);
});

test("equal lines are added together, own prices and stock are respected", async () => {
  await Stock.create({ productId: 24, productName: "Катетер", size: "variants.sizes.18g", quantity: 100, price: 2900 });
  await Stock.create({ productId: 24, productName: "Катетер", size: "variants.sizes.22g", quantity: 0, isAvailable: false });
  stock.changed();
  const q = await call("POST", "/api/orders/quote", { items: [
    { productId: 24, size: "18g", quantity: 60 },
    { productId: "24-variants.sizes.18g-nocolor", quantity: 60 },
    { productId: 24, size: "22g", quantity: 1 },
  ] });
  assert.deepEqual(q.data.items, [
    { id: "24|18g|", quantity: 120, price: 2900, available: 100, toOrder: true, off: false },
    { id: "24|22g|", quantity: 1, price: 3100, available: 0, toOrder: true, off: true },
  ]);
  const r = await call("POST", "/api/orders", { items: [...lines, { productId: 24, size: "22g", quantity: 1 }], contact });
  assert.deepEqual([r.data.code, r.data.items], ["NOT_FOR_SALE", ["24|22g|"]]);
  const pub = await call("GET", "/api/stock/public");
  assert.deepEqual(pub.data.items["24|18g|"], { q: 100, p: 2900 });
  assert.deepEqual(pub.data.items["24|22g|"], { q: 0, off: true });
});

test("an order opens by its key or for its owner, and for nobody else", async () => {
  const { order: o } = await order({ contact: { ...contact, phone: "902223344" } });
  const other = await call("POST", "/api/auth/signup", { name: "Другой", phone: "903334455", password: "secret1" });
  assert.equal((await call("GET", `/api/orders/${o.id}`)).status, 404);
  assert.equal((await call("GET", `/api/orders/${o.id}?k=wrong`)).status, 404);
  assert.equal((await call("GET", `/api/orders/${o.id}`, null, { token: other.data.accessToken })).status, 404);
  assert.equal((await call("GET", "/api/orders/not-an-id?k=1")).status, 404);
  const seen = await call("GET", `/api/orders/${o.id}?k=${o.key}`);
  assert.equal(seen.data.order.number, o.number);
  assert.equal(seen.data.order.managerNote, undefined);
  assert.equal(seen.data.order.history[0].by, undefined);
});

test("a logged-in client: details are remembered, an earlier guest order can be claimed", async () => {
  const guest = await order({ contact: { ...contact, phone: "901234567" } }); // the number has an account: stays apart
  const u = (await call("POST", "/api/auth/signup", { name: "Клиника", phone: "904445566", password: "secret1" })).data;
  const token = u.accessToken;
  const own = await order({ contact: { name: "Клиника", phone: "904445566", address: "Самарканд, Регистан 1", company: "ООО «Клиника»", inn: "301 234 567" } }, { token });
  assert.equal(own.account, "own");
  const me = (await call("GET", "/api/user/me", null, { token })).data.user;
  assert.deepEqual([me.addressText, me.company, me.inn], ["Самарканд, Регистан 1", "ООО «Клиника»", "301234567"]);

  assert.equal((await call("POST", `/api/orders/${guest.order.id}/claim`, { k: "no" }, { token })).status, 404);
  assert.equal((await call("POST", `/api/orders/${guest.order.id}/claim`, { k: guest.order.key }, { token })).status, 200);
  const list = (await call("GET", "/api/user/orders", null, { token })).data.orders;
  assert.deepEqual(list.map((x) => x.id), [own.order.id, guest.order.id]);
  // an expired login must not turn an order into somebody's: the site asks for a new token and repeats
  assert.equal((await call("POST", "/api/orders", { items: lines, contact }, { token: "stale" })).status, 401);
});

test("the client cancels while nobody works on the order", async () => {
  const { order: o } = await order({ contact: { ...contact, phone: "905556677" } });
  const r = await call("POST", `/api/orders/${o.id}/cancel`, { k: o.key });
  assert.equal(r.data.order.status, "cancelled");
  assert.equal(r.data.order.canCancel, false);
  assert.equal((await call("POST", `/api/orders/${o.id}/cancel`, { k: o.key })).data.code, "CANNOT_CANCEL");
  assert.equal((await call("POST", `/api/orders/${o.id}/pay`, { k: o.key, provider: "payme" })).data.code, "CANNOT_PAY");
  const text = await h.until(() => telegram.to("-100").find((x) => /отменил/.test(x)));
  assert.match(text, new RegExp(o.number));
});

test("links to payment pages lead back to the order", async () => {
  const { order: o, redirectUrl } = await order({ payment: "payme", contact: { ...contact, phone: "906667788" } });
  const params = Buffer.from(redirectUrl.replace("https://checkout.paycom.uz/", ""), "base64").toString();
  assert.equal(params, `m=merchant;ac.order_id=${o.id};a=93000000;l=ru;c=https://shop.test/ru/order/${o.id}/${o.key}`);
  const click = new URL((await call("POST", `/api/orders/${o.id}/pay`, { k: o.key, provider: "click" })).data.redirectUrl);
  assert.equal(click.searchParams.get("transaction_param"), o.id);
  assert.equal(click.searchParams.get("amount"), "930000.00");
  assert.equal(click.searchParams.get("return_url"), `https://shop.test/ru/order/${o.id}/${o.key}`);
  const uzum = new URL((await call("POST", `/api/orders/${o.id}/pay`, { k: o.key, provider: "uzum" })).data.redirectUrl);
  assert.deepEqual([uzum.searchParams.get("account"), uzum.searchParams.get("amount"), uzum.searchParams.get("serviceId")], [o.id, "93000000", "501"]);
});

test("payment methods in test mode are hidden from real clients", async () => {
  const shown = async () => (await call("GET", "/api/shop/config")).data;
  assert.deepEqual((await shown()).payments, ["payme", "click", "uzum"]);
  process.env.NODE_ENV = "production";
  process.env.CLICK_TEST_MODE = "true";
  try {
    const c = await shown();
    assert.deepEqual(c.payments, ["payme", "uzum"]);
    assert.equal(c.minOrder, 500000);
  } finally {
    process.env.NODE_ENV = "test";
    delete process.env.CLICK_TEST_MODE;
  }
});

test("the PDF is a request until company details are known, then an invoice", async () => {
  const { order: o } = await order({ contact: { ...contact, phone: "907778899", company: "ООО «Шифо» 😀", comment: "до 18:00" } });
  let r = await call("GET", `/api/orders/${o.id}/invoice.pdf?k=${o.key}`);
  assert.equal(r.data.subarray(0, 5).toString(), "%PDF-");
  assert.match(decodeURIComponent(r.headers.get("content-disposition")), new RegExp(`Заявка ${o.number}.pdf`));
  Object.assign(process.env, { COMPANY_NAME: "ООО «Тест»", COMPANY_INN: "300000000", COMPANY_BANK: "Банк", COMPANY_ACCOUNT: "2020", COMPANY_MFO: "00001" });
  r = await call("GET", `/api/orders/${o.id}/invoice.pdf?k=${o.key}&lang=en`);
  for (const k of ["NAME", "INN", "BANK", "ACCOUNT", "MFO"]) delete process.env[`COMPANY_${k}`];
  assert.match(decodeURIComponent(r.headers.get("content-disposition")), new RegExp(`Invoice ${o.number}.pdf`));
  const refused = await call("GET", `/api/orders/${o.id}/invoice.pdf`);
  assert.equal(refused.status, 404);
  for (const answer of [r, refused]) assert.equal(answer.headers.get("cache-control"), "no-store", "nobody on the way keeps it");
});

test("the previous site can still order through /api/payments/create", async () => {
  const u = (await call("POST", "/api/auth/register", { name: "Старый", phone: "908889900", password: "secret1" })).data;
  await call("PATCH", "/api/user/profile", { address: { city: "Ташкент", street: "Навои", house: "7" } }, { token: u.accessToken });
  const r = await call("POST", "/api/payments/create", { items: [{ productId: "24-variants.sizes.20g-nocolor", price: 1, quantity: 300 }], amount: 930000, provider: "payme" }, { token: u.accessToken });
  assert.equal(r.status, 201);
  assert.match(r.data.paymentInitData.redirectUrl, /^https:\/\/checkout\.paycom\.uz\//);
  const o = await Order.findById(r.data.orderId);
  assert.deepEqual([o.amount, o.customer.address, o.status], [930000, "Ташкент, Навои, 7", "new"]);
  assert.equal((await call("POST", "/api/payments/create", { items: [], amount: 0, provider: "payme" })).status, 401);
});

test("the client hears about the order in Telegram", async () => {
  const { order: o } = await order({ contact: { ...contact, phone: "909990011" } });
  await TelegramChat.create({ chatId: "42", phone: "+998909990011", locale: "en" });
  const orders = require("../lib/orders");
  await orders.notifyClient(await Order.findById(o.id), "shipped");
  assert.match(telegram.to("42")[0], new RegExp(`Order No. ${o.number} is on its way.*/en/order/${o.id}/${o.key}`, "s"));
});
