/**
 * Payme Merchant API (JSON-RPC). Payme calls us: may this order be paid, a payment
 * is opened, the money has come, the payment is cancelled.
 *
 * The open transaction is kept on the order itself. When it is cancelled before the
 * money came, it moves to pastTransactions and the order can be paid again.
 */
const Order = require("../models/Order");
const orders = require("../lib/orders");
const { safeEqual, basicAuth, findOrder, acceptsPayment } = require("./common");

const STATE = { CREATED: 1, PERFORMED: 2, CANCELLED: -1, REFUNDED: -2 };
const TIMEOUT = 12 * 3600 * 1000; // set by Payme
const REASON_TIMEOUT = 4;

const ERR = {
  AUTH: [-32504, { ru: "Нет доступа", uz: "Ruxsat yo‘q", en: "Access denied" }],
  AMOUNT: [-31001, { ru: "Неверная сумма", uz: "Summa noto‘g‘ri", en: "Wrong amount" }],
  NO_TX: [-31003, { ru: "Транзакция не найдена", uz: "Tranzaksiya topilmadi", en: "Transaction not found" }],
  CANNOT: [-31008, { ru: "Операция невозможна", uz: "Amalni bajarib bo‘lmaydi", en: "The operation is not possible" }],
  NO_ORDER: [-31050, { ru: "Заказ не найден", uz: "Buyurtma topilmadi", en: "Order not found" }, "order_id"],
  CLOSED: [-31051, { ru: "Заказ уже оплачен или отменён", uz: "Buyurtma to‘langan yoki bekor qilingan", en: "The order is already paid or cancelled" }, "order_id"],
  BUSY: [-31052, { ru: "Заказ уже оплачивается", uz: "Buyurtma to‘lanmoqda", en: "The order is being paid right now" }, "order_id"],
  METHOD: [-32601, "Method not found"],
  REQUEST: [-32600, "Invalid request"],
  SYSTEM: [-32400, "System error"],
};

class RpcError extends Error {
  constructor([code, message, data]) {
    super(typeof message === "string" ? message : message.en);
    this.rpc = { code, message, data: data ?? null };
  }
}
const fail = (error) => {
  throw new RpcError(error);
};

function authorized(req) {
  const given = basicAuth(req);
  const keys = [process.env.PAYCOM_MERCHANT_KEY, process.env.PAYME_KEY].filter(Boolean);
  return !!given && keys.some((key) => safeEqual(given[1], key));
}

const ms = (date) => (date ? new Date(date).getTime() : 0);

/** Order that holds this transaction, open or past. */
const findByTx = (id) =>
  id ? Order.findOne({ $or: [{ providerTransactionId: String(id) }, { "pastTransactions.id": String(id) }] }) : null;

function txOf(order, id) {
  if (order.providerTransactionId === String(id)) {
    const m = order.meta || {};
    const state =
      { completed: STATE.PERFORMED, refunded: STATE.REFUNDED, cancelled: STATE.CANCELLED, failed: STATE.CANCELLED }[order.paymentStatus] ||
      STATE.CREATED;
    return {
      id: String(id),
      open: true,
      state,
      amount: order.amount,
      time: m.paycomTime || ms(m.paycomCreatedAt),
      create: ms(m.paycomCreatedAt),
      perform: Math.abs(state) === 2 ? ms(m.paycomPerformedAt) : 0,
      cancel: state < 0 ? ms(m.paycomCancelledAt) : 0,
      reason: state < 0 ? Number(m.cancellationReason) || null : null,
    };
  }
  const t = order.pastTransactions.find((x) => x.id === String(id));
  return { id: t.id, open: false, state: STATE.CANCELLED, amount: t.amount, time: ms(t.createdAt), create: ms(t.createdAt), perform: 0, cancel: ms(t.cancelledAt), reason: t.reason ?? null };
}

const receipt = (order) => ({
  receipt_type: 0,
  items: order.items.map((i) => ({
    title: i.name,
    price: Math.round(i.price * 100),
    count: i.quantity,
    code: i.ikpuCode || "00000000000000000",
    package_code: i.package_code || "",
    vat_percent: i.vat_percent ?? 12,
  })),
});

/** Checks shared by "may it be paid" and "open a payment". The amount goes first: Payme tests it so. */
async function payable({ account, amount }) {
  const order = await findOrder(account && (account.order_id ?? account.orderId));
  if (!order) fail(ERR.NO_ORDER);
  if (Number(amount) !== Math.round(order.amount * 100)) fail(ERR.AMOUNT);
  if (order.paymentStatus === "processing") fail(ERR.BUSY);
  if (!acceptsPayment(order)) fail(ERR.CLOSED);
  return order;
}

/** Close an open transaction that brought no money; the order can be paid again. */
async function release(order, tx, reason) {
  const at = new Date();
  const closed = order.status
    ? {
        $set: { paymentStatus: "pending" },
        $unset: { providerTransactionId: 1, "meta.paycomTime": 1, "meta.paycomCreatedAt": 1, "meta.paycomPerformedAt": 1 },
        $push: { pastTransactions: { provider: "payme", id: tx.id, amount: order.amount, createdAt: new Date(tx.create), cancelledAt: at, reason } },
      }
    : { $set: { paymentStatus: "cancelled", "meta.paycomCancelledAt": at, "meta.cancellationReason": String(reason) } };
  await Order.updateOne({ _id: order._id, paymentStatus: { $in: ["processing", "pending"] }, providerTransactionId: tx.id }, closed);
}

const isStale = (tx) => Date.now() - tx.create > TIMEOUT;

const METHODS = {
  async CheckPerformTransaction(params) {
    return { allow: true, detail: receipt(await payable(params)) };
  },

  async CreateTransaction(params) {
    const id = String(params.id || "");
    if (!id) fail(ERR.REQUEST);
    const known = await findByTx(id);
    if (known) {
      const tx = txOf(known, id);
      if (tx.state !== STATE.CREATED) fail(ERR.CANNOT);
      if (isStale(tx)) {
        await release(known, tx, REASON_TIMEOUT);
        fail(ERR.CANNOT);
      }
      return { create_time: tx.create, transaction: id, state: tx.state };
    }
    const order = await payable(params);
    const time = Number(params.time) || Date.now();
    const taken = await Order.findOneAndUpdate(
      { _id: order._id, paymentStatus: { $in: ["pending", "failed"] } },
      {
        $set: {
          paymentStatus: "processing",
          paymentProvider: "payme",
          providerTransactionId: id,
          "meta.paycomTime": time,
          "meta.paycomCreatedAt": new Date(time),
        },
      },
      { returnDocument: "after" }
    );
    if (!taken) fail(ERR.BUSY);
    return { create_time: time, transaction: id, state: STATE.CREATED };
  },

  async PerformTransaction({ id }) {
    let order = await findByTx(id);
    if (!order) fail(ERR.NO_TX);
    let tx = txOf(order, id);
    if (tx.open && tx.state === STATE.CREATED) {
      if (isStale(tx)) {
        await release(order, tx, REASON_TIMEOUT);
        fail(ERR.CANNOT);
      }
      await orders.markPaid(
        { _id: order._id, paymentStatus: "processing", providerTransactionId: tx.id },
        { "meta.paycomPerformedAt": new Date(), ...(order.status ? {} : { status: "new" }) }
      );
      order = await Order.findById(order._id); // also when an equal call was faster
      tx = txOf(order, id);
    }
    if (tx.state !== STATE.PERFORMED) fail(ERR.CANNOT);
    return { transaction: tx.id, perform_time: tx.perform, state: tx.state };
  },

  async CancelTransaction({ id, reason }) {
    let order = await findByTx(id);
    if (!order) fail(ERR.NO_TX);
    let tx = txOf(order, id);
    if (tx.state > 0) {
      if (tx.state === STATE.CREATED) await release(order, tx, Number(reason) || 0);
      else
        await orders.markRefunded(
          { _id: order._id, paymentStatus: "completed", providerTransactionId: tx.id },
          { "meta.paycomCancelledAt": new Date(), "meta.cancellationReason": String(Number(reason) || 0) }
        );
      order = await Order.findById(order._id);
      tx = txOf(order, id);
    }
    return { transaction: tx.id, cancel_time: tx.cancel, state: tx.state };
  },

  async CheckTransaction({ id }) {
    const order = await findByTx(id);
    if (!order) fail(ERR.NO_TX);
    const tx = txOf(order, id);
    return { create_time: tx.create, perform_time: tx.perform, cancel_time: tx.cancel, transaction: tx.id, state: tx.state, reason: tx.reason };
  },

  async GetStatement({ from, to }) {
    const range = { $gte: new Date(Number(from) || 0), $lte: new Date(Number(to) || Date.now()) };
    const list = await Order.find({
      $or: [{ paymentProvider: "payme", "meta.paycomCreatedAt": range }, { "pastTransactions.createdAt": range }],
    });
    const transactions = [];
    for (const order of list) {
      const ids = order.pastTransactions.filter((t) => t.provider === "payme").map((t) => t.id);
      if (order.paymentProvider === "payme" && order.providerTransactionId) ids.push(order.providerTransactionId);
      for (const id of ids) {
        const tx = txOf(order, id);
        if (tx.create < range.$gte.getTime() || tx.create > range.$lte.getTime()) continue;
        transactions.push({
          id: tx.id,
          time: tx.time,
          amount: Math.round(tx.amount * 100),
          account: { order_id: String(order._id) },
          create_time: tx.create,
          perform_time: tx.perform,
          cancel_time: tx.cancel,
          transaction: tx.id,
          state: tx.state,
          reason: tx.reason,
        });
      }
    }
    return { transactions: transactions.sort((a, b) => a.time - b.time) };
  },

  /** The receipt from the tax service: the client opens it from the order page. */
  async SetFiscalData({ id, type, fiscal_data }) {
    const order = await findByTx(id);
    if (!order) fail(ERR.NO_TX);
    const key = type === "CANCEL" ? "fiscalCancel" : null;
    await Order.updateOne({ _id: order._id }, { $set: key ? { "fiscal.cancel": fiscal_data } : { fiscal: { ...(order.fiscal || {}), ...fiscal_data } } });
    return { success: true };
  },
};

/** Payme expects 200 with an error inside, whatever happens. */
async function handler(req, res) {
  const { id = null, method, params } = req.body || {};
  const answer = (body) => res.status(200).json({ jsonrpc: "2.0", id, ...body });
  try {
    if (!authorized(req)) fail(ERR.AUTH);
    if (!method || !params || typeof params !== "object") fail(ERR.REQUEST);
    if (!Object.hasOwn(METHODS, method)) fail(ERR.METHOD);
    const result = await METHODS[method](params);
    console.log("[PAYME]", method, "ok");
    answer({ result });
  } catch (err) {
    if (err instanceof RpcError) console.warn("[PAYME]", method, err.rpc.code, err.message);
    else console.error("[PAYME]", method, err);
    answer({ error: err instanceof RpcError ? err.rpc : new RpcError(ERR.SYSTEM).rpc });
  }
}

module.exports = { handler, STATE };
