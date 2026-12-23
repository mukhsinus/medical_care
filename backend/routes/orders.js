/** Orders of the shop. Open to everybody: an account is made on the way, not before. */
const express = require("express");
const auth = require("../middleware/auth");
const login = require("../lib/login");
const session = require("../lib/session");
const orders = require("../lib/orders");
const payments = require("../lib/payments");
const Order = require("../models/Order");
const User = require("../models/User");
const { ApiError } = require("../lib/errors");
const { limit } = require("../lib/rateLimit");

const router = express.Router();
const MIN = 60_000;

/** Current prices and stock for a box, nothing is saved. */
router.post("/quote", limit("quote", MIN, 120), async (req, res) => {
  res.json(orders.quoteView(await orders.quote(req.body?.items)));
});

router.post("/", limit("order", 10 * MIN, 30), auth.optional, async (req, res) => {
  const body = req.body || {};
  const { order, repeated } = await orders.createOrder({ body, user: req.user, req });

  let account = req.user ? "own" : "guest";
  let opened = null;
  if (req.user) {
    if (!repeated) await fillProfile(req.user, order.customer);
  } else {
    ({ account, opened } = await accountFor(order, repeated, res, req));
  }
  if (!repeated) orders.notifyNew(order);

  const online = order.paymentProvider !== "invoice" && orders.canPay(order);
  res.status(repeated ? 200 : 201).json({
    order: orders.viewOrder(order),
    redirectUrl: online ? payments.paymentLink(order.paymentProvider, order) : null,
    account,
    session: opened,
  });
});

/**
 * A guest with a new number gets an account and is logged in at once. If the number
 * already has an account, the order stays apart until its owner logs in: anybody can
 * type a number, and nobody should see somebody else's orders because of that.
 */
async function accountFor(order, repeated, res, req) {
  const c = order.customer;
  const known = order.userId ? await User.findById(order.userId) : await login.findByPhone(c.phone);
  if (known) {
    // the same press came twice, and the first answer was lost with its login
    const ownFresh = repeated && String(order.userId || "") === String(known._id) && !known.phoneVerified && !known.password;
    const young = Date.now() - new Date(order.createdAt).getTime() < 10 * MIN;
    if (ownFresh && young) return { account: "created", opened: await session.open(res, known, req) };
    return { account: "exists", opened: null };
  }
  try {
    const user = await login.createUser({ name: c.fullName, phone: c.phone, address: c.address, company: c.company, inn: c.inn });
    order.userId = user._id;
    order.isGuest = false;
    await Order.updateOne({ _id: order._id }, { $set: { userId: user._id, isGuest: false } });
    return { account: "created", opened: await session.open(res, user, req) };
  } catch (err) {
    if (err.code === "PHONE_TAKEN") return { account: "exists", opened: null };
    throw err;
  }
}

/** What was typed in the order is not asked for again next time. */
async function fillProfile(user, c) {
  const set = {};
  if (c.address && c.address !== user.addressText) set.addressText = c.address;
  if (c.company && c.company !== user.company) set.company = c.company;
  if (c.inn && c.inn !== user.inn) set.inn = c.inn;
  if (Object.keys(set).length) await User.updateOne({ _id: user._id }, { $set: set });
}

const visible = (req) => orders.findForVisitor(req.params.id, { key: req.query.k || req.body?.k, user: req.user });

router.get("/:id", auth.optional, async (req, res) => {
  res.json({ order: orders.viewOrder(await visible(req)) });
});

/** Pay an order that is already saved. */
router.post("/:id/pay", limit("pay", 10 * MIN, 30), auth.optional, async (req, res) => {
  const order = await visible(req);
  const provider = req.body?.provider;
  if (!payments.isOn(provider)) throw new ApiError(400, "PAYMENT_OFF", "Этот способ оплаты сейчас недоступен");
  if (!orders.canPay(order)) throw new ApiError(409, "CANNOT_PAY", "Этот заказ уже оплачен или отменён");
  orders.assertFiscal(order.items);
  // the provider that holds an open transaction is set by its own messages
  if (order.paymentStatus !== "processing" && order.paymentProvider !== provider) {
    order.paymentProvider = provider;
    await Order.updateOne({ _id: order._id, paymentStatus: { $ne: "processing" } }, { $set: { paymentProvider: provider } });
  }
  res.json({ redirectUrl: payments.paymentLink(provider, order) });
});

router.post("/:id/cancel", auth.optional, async (req, res) => {
  const order = await visible(req);
  if (!orders.canCancel(order)) throw new ApiError(409, "CANNOT_CANCEL", "Заказ уже в работе. Позвоните нам, чтобы его отменить");
  const cancelled = await orders.setStatus(order, "cancelled", { by: "client" });
  orders.notifyCancelledByClient(cancelled);
  res.json({ order: orders.viewOrder(cancelled) });
});

/** Put an order made without logging in into the account. The key proves it is theirs. */
router.post("/:id/claim", auth, async (req, res) => {
  const order = await visible(req);
  if (!order.userId) {
    await Order.updateOne({ _id: order._id, userId: null }, { $set: { userId: req.user._id, isGuest: false } });
  }
  res.json({ order: orders.viewOrder(await Order.findById(order._id)) });
});

router.get("/:id/invoice.pdf", auth.optional, async (req, res) => {
  const order = await visible(req);
  const { invoicePdf } = require("../lib/invoice");
  const { buffer, name } = await invoicePdf(order, req.query.lang);
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `inline; filename="medicare-${orders.labelOf(order)}.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`,
    "Cache-Control": "private, no-store",
  });
  res.send(buffer);
});

module.exports = router;
