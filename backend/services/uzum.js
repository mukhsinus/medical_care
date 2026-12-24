/**
 * Uzum Bank Merchant API: check -> create -> confirm, plus reverse and status.
 * Errors are answered with HTTP 400 and a numeric code as text.
 */
const express = require("express");
const Order = require("../models/Order");
const orders = require("../lib/orders");
const { safeEqual, basicAuth, findOrder, acceptsPayment } = require("./common");

const ERR = {
  AUTH: "10001",
  PARAMS: "10005",
  SERVICE: "10006",
  NO_ORDER: "10007",
  PAID: "10008",
  CANCELLED: "10009",
  EXISTS: "10010",
  AMOUNT: "10011",
  NO_TX: "10014",
  TX_CANCELLED: "10015",
  CONFIRMED: "10016",
  REVERSED: "10018",
  SYSTEM: "99999",
};
const TIMEOUT = 30 * 60 * 1000;

class UzumError extends Error {
  constructor(code) {
    super(code);
    this.errorCode = code;
  }
}
const fail = (code) => {
  throw new UzumError(code);
};

const field = () => process.env.UZUM_ACCOUNT_FIELD || "account";
/** The account comes as {account: {value: "…"}}. */
const accountOf = (params) => {
  const v = params && params[field()];
  return v && typeof v === "object" ? v.value : v;
};
const account = (order) => ({ [field()]: { value: String(order._id) } });
const tiyin = (order) => Math.round(order.amount * 100);
const time = (date) => (date ? new Date(date).getTime() : null);

const findByTx = async (transId) => (transId && (await Order.findOne({ "meta.uzumTransId": String(transId) }))) || fail(ERR.NO_TX);

function stateOf(order) {
  if (order.meta.uzumReversedAt || ["refunded", "cancelled"].includes(order.paymentStatus)) return "REVERSED";
  if (order.paymentStatus === "completed" && order.paymentProvider === "uzum") return "CONFIRMED";
  if (order.paymentStatus !== "processing" || Date.now() - time(order.meta.uzumCreatedAt) > TIMEOUT) return "FAILED";
  return "CREATED";
}

async function payable(params) {
  const ref = accountOf(params);
  if (!ref) fail(ERR.PARAMS);
  const order = await findOrder(ref);
  if (!order) fail(ERR.NO_ORDER);
  if (order.paymentStatus === "completed") fail(ERR.PAID);
  if (!acceptsPayment(order)) fail(ERR.CANCELLED);
  return order;
}

const ACTIONS = {
  async check({ params }) {
    const order = await payable(params);
    return { timestamp: Date.now(), status: "OK", data: account(order) };
  },

  async create({ params, transId, amount }) {
    if (!transId) fail(ERR.PARAMS);
    if (await Order.exists({ "meta.uzumTransId": String(transId) })) fail(ERR.EXISTS);
    const order = await payable(params);
    if (Number(amount) !== tiyin(order)) fail(ERR.AMOUNT);
    // an unfinished Uzum payment older than half an hour is dead and gives way to a new one
    const stale = order.paymentStatus === "processing" && order.paymentProvider === "uzum" && stateOf(order) === "FAILED";
    if (order.paymentStatus === "processing" && !stale) fail(ERR.PAID);
    const at = new Date();
    const taken = await Order.findOneAndUpdate(
      { _id: order._id, paymentStatus: order.paymentStatus, providerTransactionId: order.providerTransactionId ?? null },
      {
        $set: {
          paymentStatus: "processing",
          paymentProvider: "uzum",
          providerTransactionId: String(transId),
          "meta.uzumTransId": String(transId),
          "meta.uzumCreatedAt": at,
        },
        $unset: { "meta.uzumReversedAt": 1 },
      },
      { returnDocument: "after" }
    );
    if (!taken) fail(ERR.SYSTEM);
    return { transId, status: "CREATED", transTime: at.getTime(), data: account(order), amount: tiyin(order) };
  },

  async confirm({ transId, paymentSource, phone, cardType }) {
    const order = await findByTx(transId);
    const state = stateOf(order);
    if (state === "CONFIRMED") fail(ERR.CONFIRMED);
    if (state !== "CREATED") fail(ERR.TX_CANCELLED);
    const at = new Date();
    const paid = await orders.markPaid(
      { _id: order._id, paymentStatus: "processing", providerTransactionId: String(transId) },
      {
        "meta.uzumConfirmedAt": at,
        "meta.uzumPaymentSource": String(paymentSource ?? ""),
        "meta.uzumPhone": String(phone ?? ""),
        "meta.uzumCardType": String(cardType ?? ""),
        ...(order.status ? {} : { status: "new" }),
      }
    );
    if (!paid) fail(ERR.CONFIRMED); // an equal message was faster
    return { transId, status: "CONFIRMED", confirmTime: at.getTime(), data: account(order), amount: tiyin(order) };
  },

  async reverse({ transId }) {
    const order = await findByTx(transId);
    if (order.meta.uzumReversedAt) fail(ERR.REVERSED);
    const at = new Date();
    const mine = { _id: order._id, providerTransactionId: String(transId) };
    if (order.paymentStatus === "completed")
      await orders.markRefunded({ ...mine, paymentStatus: "completed" }, { "meta.uzumReversedAt": at, "meta.uzumRefundedAt": at });
    else
      await Order.updateOne(
        { ...mine, paymentStatus: "processing" },
        { $set: { paymentStatus: order.status ? "pending" : "cancelled", "meta.uzumReversedAt": at }, $unset: { providerTransactionId: 1 } }
      );
    return { transId, status: "REVERSED", reverseTime: at.getTime(), data: account(order), amount: tiyin(order) };
  },

  async status({ transId }) {
    const order = await findByTx(transId);
    return {
      transId,
      status: stateOf(order),
      transTime: time(order.meta.uzumCreatedAt),
      confirmTime: time(order.meta.uzumConfirmedAt),
      reverseTime: time(order.meta.uzumReversedAt),
      data: account(order),
      amount: tiyin(order),
    };
  },
};

function authorized(req) {
  const given = basicAuth(req);
  const { UZUM_USERNAME: login, UZUM_PASSWORD: password } = process.env;
  return !!(given && login && password) && safeEqual(given.join(":"), `${login}:${password}`);
}

const router = express.Router();
for (const [name, run] of Object.entries(ACTIONS)) {
  router.post(`/${name}`, async (req, res) => {
    const body = req.body || {};
    try {
      if (!authorized(req)) fail(ERR.AUTH);
      if (!process.env.UZUM_SERVICE_ID || String(body.serviceId) !== process.env.UZUM_SERVICE_ID) fail(ERR.SERVICE);
      const answer = await run(body);
      console.log("[UZUM]", name, answer.status);
      res.json({ serviceId: body.serviceId, ...answer });
    } catch (err) {
      const code = err instanceof UzumError ? err.errorCode : ERR.SYSTEM;
      if (code === ERR.SYSTEM) console.error("[UZUM]", name, err);
      else console.warn("[UZUM]", name, code);
      res.status(400).json({ serviceId: body.serviceId, timestamp: Date.now(), status: "FAILED", errorCode: code });
    }
  });
}

module.exports = router;
