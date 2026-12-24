const assert = require("node:assert/strict");
const net = require("net");
const h = require("./helper");
const test = h.suite();
const { call, telegram, order, contact } = h;
const bot = require("../bot/index");
const login = require("../lib/login");
const { onUpdate } = require("../bot/handlers");
const User = require("../models/User");
const Order = require("../models/Order");
const BotLease = require("../models/BotLease");
const LoginRequest = require("../models/LoginRequest");
const RefreshToken = require("../models/RefreshToken");

const post = (path, body, options) => call("POST", `/api/auth/${path}`, body, options);
const signup = async (phone, extra = {}) => (await post("signup", { name: "Клиент", phone, password: "secret1", ...extra })).data;
const codeFrom = (text) => /<code>(\d{6})<\/code>/.exec(text)[1];
const wrong = (code) => (code === "111111" ? "222222" : "111111");
const person = (id, extra = {}) => ({ chat: { id, type: "private" }, from: { id, language_code: "ru" }, ...extra });
const botIsOn = async () => {
  await BotLease.updateOne({ _id: "poller" }, { $set: { owner: "test", username: "medicare_test_bot", until: new Date(Date.now() + 60_000) } }, { upsert: true });
  login.forgetBotName();
};

test("sign up and log in with the phone in any form", async () => {
  const s = await signup("90 100 20 30");
  assert.equal(s.user.phone, "+998901002030");
  assert.equal((await post("signup", { name: "Ещё раз", phone: "+998901002030" })).data.code, "PHONE_TAKEN");
  for (const phone of ["901002030", "+998 90 100-20-30", "998901002030"]) {
    const r = await post("login", { phone, password: "secret1" });
    assert.equal(r.status, 200, phone);
    assert.equal(r.data.user.id, s.user.id);
  }
  assert.equal((await post("login", { identifier: "Клиент", password: "secret1" })).status, 200, "the old form sends a name");
  const bad = await post("login", { phone: "901002030", password: "nope" });
  assert.deepEqual([bad.status, bad.data.code], [400, "BAD_PASSWORD"]);
  assert.equal(JSON.stringify(s).includes("$2"), false, "no password hash in the answer");
  assert.equal((await post("signup", { name: "А", phone: "901002031" })).data.code, "NEED_NAME");
  assert.equal((await post("signup", { name: "Анна", phone: "901002031", password: "123" })).data.code, "SHORT_PASSWORD");
  assert.equal((await post("signup", { name: "Анна", phone: "901002031", email: "x" })).data.code, "BAD_EMAIL");
});

test("accounts of the old site still open, their phones are put right", async () => {
  const password = await login.hash("oldpass");
  await User.create({ name: "Старый", phone: "+998 91 200 30 40", password });
  await User.create({ name: "Обрезанный", phone: "+9981234567", password }); // 99 123 45 67 saved by the old form
  assert.equal((await post("start", { phone: "912003040" })).data.known, true);
  assert.equal((await post("login", { phone: "91 200 30 40", password: "oldpass" })).status, 200);
  assert.ok(await h.until(() => User.findOne({ phone: "+998912003040" })));
  assert.equal((await post("login", { phone: "99 123 45 67", password: "oldpass" })).data.user.name, "Обрезанный");
});

test("an e-mail saved with capital letters is the same e-mail", async () => {
  await User.create({ name: "Азиза", phone: "+998907770001", email: "Aziza.K@Mail.uz", password: await login.hash("oldpass") });
  for (const identifier of ["aziza.k@mail.uz", "Aziza.K@Mail.uz", " AZIZA.K@MAIL.UZ "])
    assert.equal((await post("login", { identifier, password: "oldpass" })).data.user?.name, "Азиза", identifier);
  assert.equal((await post("login", { identifier: "azizaxk@mail.uz", password: "oldpass" })).status >= 400, true, "a dot is a dot");
  const other = await post("signup", { name: "Другая", phone: "907770002", email: "aziza.k@mail.uz", password: "secret1" });
  assert.deepEqual([other.status, other.data.code], [409, "EMAIL_TAKEN"]);
  const own = await post("login", { phone: "907770001", password: "oldpass" });
  const kept = await h.call("PATCH", "/api/user/profile", { name: "Азиза", email: "aziza.k@mail.uz" }, { token: own.data.accessToken });
  assert.deepEqual([kept.status, kept.data.user.email], [200, "aziza.k@mail.uz"], "its owner may save it again");
});

test("guessing a password is stopped", async () => {
  await signup("903000001");
  let last;
  for (let i = 0; i < 11; i++) last = await post("login", { identifier: "903000001", password: "guess" + i });
  assert.deepEqual([last.status, last.data.code], [429, "TOO_MANY"]);
  assert.ok(last.data.wait > 0);
});

test("one client's attempts do not close the door for the others behind the same proxy", async () => {
  const ask = (client) =>
    h.call("POST", "/api/auth/forgot-password", { email: "nobody@mail.uz" }, { headers: { "X-Real-IP": "172.68.12.4", "CF-Connecting-IP": client } });
  let last;
  for (let i = 0; i < 6; i++) last = await ask("213.230.90.7");
  assert.equal(last.status, 429);
  assert.notEqual((await ask("213.230.90.8")).status, 429);
});

test("a refresh token is exchanged, two tabs do not log each other out", async () => {
  const s = await signup("903000002");
  const [a, b] = await Promise.all([post("refresh", { refreshToken: s.refreshToken }), post("refresh", { refreshToken: s.refreshToken })]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  assert.equal(a.data.refreshToken, b.data.refreshToken);
  assert.notEqual(a.data.refreshToken, s.refreshToken);
  assert.equal(await RefreshToken.countDocuments({ userId: s.user.id }), 2);
  await RefreshToken.updateOne({ token: s.refreshToken }, { $set: { expiresAt: new Date(Date.now() - 1) } }); // the minute is over
  assert.equal((await post("refresh", { refreshToken: s.refreshToken })).status, 401);
  // the cookie works as well as the body
  const viaCookie = await post("refresh", null, { headers: { Cookie: `refreshToken=${encodeURIComponent(a.data.refreshToken)}` } });
  assert.equal(viaCookie.status, 200);
  assert.equal((await post("logout", { refreshToken: viaCookie.data.refreshToken })).status, 200);
  assert.equal((await post("refresh", { refreshToken: viaCookie.data.refreshToken })).status, 401);
  assert.equal((await post("refresh", {})).status, 401);
});

test("no bot: Telegram is not offered", async () => {
  await BotLease.deleteMany({});
  login.forgetBotName();
  assert.equal((await post("start", { phone: "904000001" })).data.telegram, false);
  assert.equal((await post("code", { phone: "904000001" })).data.code, "NO_TELEGRAM");
});

test("a new client comes in through Telegram without a password", async () => {
  await botIsOn();
  const phone = "904000002";
  const start = await post("start", { phone });
  assert.deepEqual([start.data.known, start.data.telegram, start.data.telegramKnown], [false, true, false]);
  const { request, sent, link } = (await post("code", { phone, locale: "uz" })).data;
  assert.equal(sent, false);
  assert.equal(link, `https://t.me/medicare_test_bot?start=l_${request}`);

  await onUpdate({ message: person(501, { text: `/start l_${request}` }) });
  assert.match(telegram.to(501).at(-1), /\+998 90 400 00 02/);
  assert.equal(telegram.calls.at(-1).body.reply_markup.keyboard[0][0].request_contact, true);

  await onUpdate({ message: person(501, { contact: { phone_number: "998904000002", user_id: 999 } }) });
  assert.match(telegram.to(501).at(-1), /boshqa odamning kontakti/, "a contact of another person proves nothing");
  assert.equal((await LoginRequest.findById(request)).codeHash, undefined);

  await onUpdate({ message: person(501, { contact: { phone_number: "998904000002", user_id: 501 } }) });
  const code = codeFrom(telegram.to(501).at(-1));
  const no = await post("verify", { request, code: wrong(code) });
  assert.deepEqual([no.data.code, no.data.left], ["BAD_CODE", 4]);
  const yes = await post("verify", { request, code: `${code.slice(0, 3)} ${code.slice(3)}`, name: "Дилшод" });
  assert.equal(yes.status, 200);
  assert.deepEqual([yes.data.isNew, yes.data.user.name, yes.data.user.phoneVerified], [true, "Дилшод", true]);
  assert.equal((await post("verify", { request, code })).data.code, "CODE_EXPIRED", "a code works once");

  // next time the chat is known: the code comes without opening the bot
  telegram.clear();
  assert.equal((await post("start", { phone })).data.telegramKnown, true);
  const again = (await post("code", { phone })).data;
  assert.equal(again.sent, true);
  assert.equal((await post("verify", { request: again.request, code: codeFrom(telegram.to(501)[0]) })).data.isNew, false);
});

test("a number typed on the site must be the number of the Telegram", async () => {
  await botIsOn();
  const { request } = (await post("code", { phone: "904000003" })).data;
  await onUpdate({ message: person(502, { text: `/start l_${request}` }) });
  await onUpdate({ message: person(502, { contact: { phone_number: "+998901111111", user_id: 502 } }) });
  assert.match(telegram.to(502).at(-1), /\+998 90 111 11 11/);
  assert.equal((await LoginRequest.findById(request)).codeHash, undefined);
  await onUpdate({ message: person(502, { text: "/start l_aaaaaaaaaaaaaaaaaaaa" }) });
  assert.match(telegram.to(502).at(-1), /не действует/);
});

test("the account connects Telegram for news, no code is needed", async () => {
  await botIsOn();
  const s = await signup("904000009");
  const connected = async () => (await call("GET", "/api/user/me", undefined, { token: s.accessToken })).data.user.telegram;
  assert.equal(await connected(), false);
  await onUpdate({ message: person(509, { text: "/start news_uz" }) });
  assert.equal(telegram.calls.at(-1).body.reply_markup.keyboard[0][0].request_contact, true);
  await onUpdate({ message: person(509, { contact: { phone_number: "998904000009", user_id: 509 } }) });
  assert.match(telegram.to(509).at(-1), /Raqam saqlandi/);
  assert.equal(await connected(), true);
  await onUpdate({ message: person(509, { text: "/start news_ru" }) }); // pressed once more
  assert.match(telegram.to(509).at(-1), /Номер сохранён/);
});

test("five wrong codes end the attempt", async () => {
  await botIsOn();
  const phone = "904000002";
  const { request } = (await post("code", { phone })).data;
  const code = codeFrom(telegram.to(501)[0]);
  for (let i = 0; i < 5; i++) await post("verify", { request, code: wrong(code) });
  assert.equal((await post("verify", { request, code })).data.code, "CODE_EXPIRED");
});

test("whoever took a foreign number loses it when its owner comes", async () => {
  await botIsOn();
  const phone = "905000001";
  const thief = await signup(phone, { name: "Чужой" });
  const mine = await order({ contact: { ...contact, phone } }); // ordered as a guest: the number is taken, stays apart
  assert.equal(mine.account, "exists");
  await login.linkChat({ chatId: "503", phone: "+998905000001", locale: "ru" });
  const { request } = (await post("code", { phone })).data;
  const owner = (await post("verify", { request, code: codeFrom(telegram.to(503)[0]) })).data;
  assert.equal(owner.passwordCleared, true);
  assert.equal(owner.user.hasPassword, false);
  assert.equal((await post("login", { phone, password: "secret1" })).status, 400);
  assert.equal((await post("refresh", { refreshToken: thief.refreshToken })).status, 401);
  const list = (await call("GET", "/api/user/orders", null, { token: owner.accessToken })).data.orders;
  assert.deepEqual(list.map((o) => o.id), [mine.order.id], "guest orders with this number are now in the account");
  // a new password may be set at once, without the old one
  const set = await call("PATCH", "/api/user/password", { newPassword: "myown77" }, { token: owner.accessToken });
  assert.equal(set.status, 200);
  assert.equal((await post("login", { phone, password: "myown77" })).status, 200);
});

test("the account can be changed", async () => {
  const s = await signup("906000001");
  await signup("906000002", { email: "busy@test.uz" });
  const token = s.accessToken;
  const patch = (body) => call("PATCH", "/api/user/profile", body, { token });
  const ok = await patch({ name: "  Новое   имя ", email: "Me@Test.uz", company: "ООО", inn: "123 456 789", addressText: "Ташкент" });
  assert.deepEqual([ok.data.user.name, ok.data.user.email, ok.data.user.inn, ok.data.user.addressText], ["Новое имя", "me@test.uz", "123456789", "Ташкент"]);
  assert.equal((await patch({ email: "" })).data.user.email, "");
  assert.equal((await patch({ email: "busy@test.uz" })).data.code, "EMAIL_TAKEN");
  assert.equal((await patch({ phone: "906000002" })).data.code, "PHONE_TAKEN");
  assert.equal((await patch({ phone: "906000003" })).data.user.phone, "+998906000003");
  assert.equal((await patch({ role: "admin" })).data.user.role, "user");

  const pass = (body) => call("PATCH", "/api/user/password", body, { token });
  assert.equal((await pass({ newPassword: "another1" })).data.code, "BAD_PASSWORD");
  const other = await post("login", { phone: "906000003", password: "secret1" });
  assert.equal((await pass({ currentPassword: "secret1", newPassword: "another1" })).status, 200);
  assert.equal((await post("refresh", { refreshToken: other.data.refreshToken })).status, 401, "other devices are logged out");
  assert.equal((await call("GET", "/api/user/me")).status, 401);
});

test("a one-time link logs in once", async () => {
  const s = await signup("907000001");
  const link = new URL(await login.makeLink({ _id: s.user.id }, 60_000, "uz"));
  assert.equal(link.pathname, "/uz/reset-password");
  const body = { id: link.searchParams.get("id"), token: link.searchParams.get("token") };
  assert.equal((await post("link", { ...body, token: "x" })).data.code, "LINK_EXPIRED");
  assert.equal((await post("reset-password", { ...body, password: "1" })).data.code, "SHORT_PASSWORD");
  const opened = await post("link", body);
  assert.equal(opened.data.user.canSetPassword, true);
  assert.equal((await post("link", body)).data.code, "LINK_EXPIRED");
  for (const evil of [{ id: { $ne: null }, token: { $ne: null } }, { id: s.user.id, token: { $ne: null } }, {}])
    assert.equal((await post("link", evil)).data.code, "LINK_EXPIRED");
});

test("a letter with the link is really sent", async () => {
  await signup("907000002", { email: "letter@test.uz" });
  assert.equal((await post("forgot-password", { email: "letter@test.uz" })).data.code, "NO_MAIL");
  const got = [];
  const smtp = net.createServer((socket) => {
    let inData = false;
    socket.write("220 test\r\n");
    socket.on("data", (chunk) => {
      const text = chunk.toString();
      got.push(text);
      if (inData) {
        if (text.endsWith("\r\n.\r\n")) (inData = false), socket.write("250 ok\r\n");
        return;
      }
      for (const line of text.trim().split("\r\n")) {
        if (/^DATA/i.test(line)) (inData = true), socket.write("354 go\r\n");
        else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
        else if (/^EHLO/i.test(line)) socket.write("250-test\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH/i.test(line)) socket.write("235 ok\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise((r) => smtp.listen(0, "127.0.0.1", r));
  Object.assign(process.env, { MAIL_HOST: "127.0.0.1", MAIL_PORT: String(smtp.address().port), MAIL_USER: "u", MAIL_PASS: "p", MAIL_FROM: "shop@test.uz" });
  try {
    assert.equal((await post("start", { phone: "907000002" })).data.email, "l•••••@test.uz");
    assert.equal((await post("forgot-password", { phone: "907000002", locale: "ru" })).status, 200);
    const all = got.join("");
    assert.match(all, /RCPT TO:<letter@test\.uz>/);
    assert.match(all, /Subject: =\?UTF-8/);
    assert.equal((await post("forgot-password", { email: "nobody@test.uz" })).status, 200, "unknown addresses are not told apart");
  } finally {
    for (const k of ["HOST", "PORT", "USER", "PASS", "FROM"]) delete process.env[`MAIL_${k}`];
    smtp.close();
  }
});

test("the bot reads messages, alone, and gives up its place when stopped", async () => {
  await BotLease.deleteMany({});
  login.forgetBotName();
  bot.start();
  await h.until(() => telegram.polls > 0, "polling");
  login.forgetBotName();
  assert.equal(await login.botName(), "medicare_test_bot");
  telegram.updates.push({ update_id: 1, message: person(777, { text: "привет" }) });
  assert.match((await h.until(() => telegram.to(777).length && telegram.to(777)))[0], /Здравствуйте/);
  await bot.stop();
  login.forgetBotName();
  assert.equal(await login.botName(), null);

  // another server holds the place: this one stays silent
  await botIsOn();
  const before = telegram.polls;
  bot.start();
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(telegram.polls, before);
  await bot.stop();
  assert.equal((await BotLease.findById("poller")).owner, "test");
});
