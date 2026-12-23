/**
 * Click SHOP API: one address, action 0 = may the order be paid, action 1 = the money has come.
 * Every message is signed with the secret key.
 */
const crypto = require("crypto");
const Order = require("../models/Order");
const orders = require("../lib/orders");
const { safeEqual, findOrder, acceptsPayment } = require("./common");

const ERR = {
  OK: [0, "Success"],
  SIGN: [-1, "SIGN CHECK FAILED"],
  AMOUNT: [-2, "Incorrect parameter amount"],
  ACTION: [-3, "Action not found"],
  PAID: [-4, "Already paid"],
  NO_ORDER: [-5, "Order not found"],
  NO_TX: [-6, "Transaction does not exist"],
  FAILED: [-7, "Failed to update"],
  REQUEST: [-8, "Error in request from click"],
  CANCELLED: [-9, "Transaction cancelled"],
};

function signed(p) {
  const secret = process.env.CLICK_SECRET_KEY;
  if (!secret || !p.sign_string) return false;
  const prepared = Number(p.action) === 1 ? p.merchant_prepare_id ?? "" : "";
  const expected = crypto
    .createHash("md5")
    .update(`${p.click_trans_id}${p.service_id}${secret}${p.merchant_trans_id}${prepared}${p.amount}${p.action}${p.sign_time}`)
    .digest("hex");
  return safeEqual(expected, String(p.sign_string).toLowerCase());
}

async function handler(req, res) {
  const p = req.body || {};
  const answer = ([error, error_note], extra = {}) => {
    (error ? console.warn : console.log)("[CLICK]", "action", p.action, error, error_note);
    res.json({ click_trans_id: p.click_trans_id, merchant_trans_id: p.merchant_trans_id, ...extra, error, error_note });
  };
  try {
    if (!signed(p)) return answer(ERR.SIGN);
    const action = Number(p.action);
    if (action !== 0 && action !== 1) return answer(ERR.ACTION);

    const order = await findOrder(p.merchant_trans_id);
    if (!order) return answer(ERR.NO_ORDER);
    const ours = order.number || String(order._id); // what we call this payment on our side
    const tx = String(p.click_trans_id);

    if (action === 0) {
      if (Number(p.amount) !== order.amount) return answer(ERR.AMOUNT);
      if (order.paymentStatus === "completed") return answer(ERR.PAID);
      if (!acceptsPayment(order)) return answer(ERR.CANCELLED);
      return answer(ERR.OK, { merchant_prepare_id: ours });
    }

    if (![String(order.number), String(order._id)].includes(String(p.merchant_prepare_id))) return answer(ERR.NO_TX);
    if (order.paymentStatus === "completed")
      return order.providerTransactionId === tx ? answer(ERR.OK, { merchant_confirm_id: ours }) : answer(ERR.PAID);
    // Click tells that the money did not come: the order stays unpaid and can be paid again
    if (Number(p.error) < 0) return answer(ERR.CANCELLED);
    if (Number(p.amount) !== order.amount) return answer(ERR.AMOUNT);
    if (!acceptsPayment(order)) return answer(ERR.CANCELLED);

    // a payment opened earlier in another system stays findable, but can no longer bring money
    const past = order.providerTransactionId
      ? { pastTransactions: { provider: order.paymentProvider, id: order.providerTransactionId, amount: order.amount, createdAt: order.meta?.paycomCreatedAt || order.meta?.uzumCreatedAt, cancelledAt: new Date(), reason: 5 } }
      : {};
    const paid = await orders.markPaid(
      { _id: order._id, paymentStatus: order.paymentStatus, providerTransactionId: order.providerTransactionId ?? null },
      { paymentProvider: "click", providerTransactionId: tx, ...(order.status ? {} : { status: "new" }) },
      past
    );
    if (!paid) {
      const now = await Order.findById(order._id); // an equal message was faster
      if (now.paymentStatus !== "completed" || now.providerTransactionId !== tx) return answer(ERR.FAILED);
    }
    return answer(ERR.OK, { merchant_confirm_id: ours });
  } catch (err) {
    console.error("[CLICK]", err);
    return answer(ERR.FAILED);
  }
}

module.exports = { handler };
