/** Addresses that payment systems call, and the old way of ordering from the previous site. */
const express = require("express");
const auth = require("../middleware/auth");
const session = require("../lib/session");
const orders = require("../lib/orders");
const payments = require("../lib/payments");
const payme = require("../services/payme");
const click = require("../services/click");
const { ApiError } = require("../lib/errors");

const router = express.Router();

router.post("/payme/callback", payme.handler);
router.post("/click/callback", click.handler);

/**
 * The previous site sends goods with its own prices. Only what and how many is taken from
 * it, the sum is counted here. Can be removed once the new site is live everywhere.
 */
router.post("/create", auth, async (req, res) => {
  const { provider, amount } = req.body || {};
  let { items } = req.body || {};
  if (typeof items === "string") {
    try {
      items = JSON.parse(items);
    } catch {
      throw new ApiError(400, "EMPTY", "Не удалось прочитать список товаров");
    }
  }
  if (!["payme", "click", "uzum"].includes(provider)) throw new ApiError(400, "PAYMENT_OFF", "Неизвестный способ оплаты");
  const { order } = await orders.createOrder({
    body: {
      items,
      total: amount,
      payment: provider,
      contact: { name: req.user.name, phone: req.user.phone, address: req.user.addressText || session.oldAddress(req.user.address) },
    },
    user: req.user,
    req,
  });
  orders.notifyNew(order);
  res.status(201).json({ orderId: order._id, provider, paymentInitData: { redirectUrl: payments.paymentLink(provider, order) } });
});

module.exports = router;
