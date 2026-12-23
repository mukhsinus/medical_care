/**
 * The real app on a random port, a real database with a random name and a stand-in for
 * Telegram. Needs a MongoDB: TEST_MONGO_URI, by default the local one. Without it tests are skipped.
 */
const crypto = require("crypto");
const http = require("http");
const nodeTest = require("node:test");

Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: "test-secret",
  FRONTEND_URL: "https://shop.test",
  TELEGRAM_BOT_TOKEN: "1:test",
  PAYCOM_MERCHANT_ID: "merchant",
  PAYCOM_MERCHANT_KEY: "payme-key",
  CLICK_SERVICE_ID: "77",
  CLICK_MERCHANT_ID: "88",
  CLICK_SECRET_KEY: "click-key",
  UZUM_SERVICE_ID: "501",
  UZUM_USERNAME: "uzum",
  UZUM_PASSWORD: "uzum-key",
});
for (const key of ["PAYME_KEY", "PAYMENTS_MOCK", "MIN_ORDER_AMOUNT", "MAIL_HOST", "COMPANY_NAME"]) delete process.env[key];

const mongoose = require("mongoose");
const rateLimit = require("../lib/rateLimit");

const uri = (process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017/").replace(/\/[^/]*$/, "/") + "t_" + crypto.randomBytes(5).toString("hex");

/* ---------------------------------------------------------------- Telegram */

const telegram = { calls: [], updates: [], fail: {}, polls: 0 };
/** Texts sent to a chat, newest last. */
telegram.to = (chatId) => telegram.calls.filter((c) => c.method === "sendMessage" && String(c.body.chat_id) === String(chatId)).map((c) => c.body.text);
telegram.clear = () => {
  telegram.calls.length = 0;
};
const telegramServer = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (x) => (raw += x));
  req.on("end", () => {
    const method = req.url.split("/").pop();
    const body = raw ? JSON.parse(raw) : {};
    const reply = (o) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(o));
    if (telegram.fail[method]) return reply({ ok: false, ...telegram.fail[method] });
    if (method === "getWebhookInfo") return reply({ ok: true, result: { url: "" } });
    if (method === "getMe") return reply({ ok: true, result: { username: "medicare_test_bot" } });
    if (method === "getUpdates") {
      telegram.polls++;
      const list = telegram.updates.splice(0);
      return list.length ? reply({ ok: true, result: list }) : setTimeout(() => reply({ ok: true, result: [] }), 60);
    }
    telegram.calls.push({ method, body });
    reply({ ok: true, result: { message_id: telegram.calls.length } });
  });
});

/* ---------------------------------------------------------------- the shop */

let server;
let base;

async function start() {
  await new Promise((r) => telegramServer.listen(0, "127.0.0.1", r));
  process.env.TELEGRAM_API_URL = `http://127.0.0.1:${telegramServer.address().port}`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 2000 });
  const app = require("../app").createApp(); // loads the models
  await Promise.all(
    Object.values(mongoose.models).map((m) =>
      m.init().catch((e) => {
        if (!/not implemented/.test(e.message)) throw e; // FerretDB has no indexes that expire by themselves
      })
    )
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
}

async function stop() {
  await mongoose.connection.dropDatabase().catch(() => {});
  await mongoose.disconnect();
  server?.close();
  server?.closeAllConnections();
  telegramServer.close();
  telegramServer.closeAllConnections();
}

/** Starts everything for one test file and gives back `test`, which is skipped when there is no database. */
function suite() {
  let problem = "";
  nodeTest.before(() => start().catch((e) => (problem = e.message)));
  nodeTest.after(stop);
  return (name, run) =>
    nodeTest.test(name, async (t) => {
      if (problem) return t.skip(problem);
      rateLimit.reset();
      telegram.clear();
      await run(t);
    });
}

/** call("POST", "/api/orders", body, {token}) -> {status, data} */
async function call(method, path, body, { token, headers = {}, form } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(body && !form ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? (form ? new URLSearchParams(body) : JSON.stringify(body)) : undefined,
  });
  const type = res.headers.get("content-type") || "";
  return { status: res.status, headers: res.headers, data: type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}

/** Wait until something that happens in the background has happened. */
async function until(check, what = "it") {
  for (let i = 0; i < 100; i++) {
    const value = await check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`waited for ${what} in vain`);
}

/* ---------------------------------------------------------------- ready-made things */

const contact = { name: "Азиза", phone: "90 123 45 67", address: "Ташкент, Чиланзар 5" };
/** 24|20g is an IV cannula, 1|5ml a syringe: see data/catalog.json */
const lines = [{ productId: 24, size: "20g", quantity: 300 }];

const { findVariant } = require("../lib/catalog");
const sum = (items) => items.reduce((s, i) => s + findVariant(i).price * i.quantity, 0);

async function order(extra = {}, options) {
  const { data, status } = await call("POST", "/api/orders", { items: lines, contact, payment: "invoice", ...extra }, options);
  if (status >= 300) throw new Error(JSON.stringify(data));
  return data;
}

async function admin() {
  const User = require("../models/User");
  const signed = await call("POST", "/api/auth/signup", { name: "Админ", phone: "+998 55 901 30 22", password: "secret1" });
  await User.updateOne({ _id: signed.data.user.id }, { $set: { role: "admin" } });
  return signed.data.accessToken;
}

module.exports = { suite, base: () => base, call, until, telegram, contact, lines, sum, order, admin, mongoose };
