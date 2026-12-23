const crypto = require("crypto");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const orders = require("../lib/orders");

const digest = (s) => crypto.createHash("sha256").update(String(s)).digest();
/** Compare secrets without leaking how much of them matched. */
const safeEqual = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));

/** "Basic base64(login:password)" -> [login, password] or null */
function basicAuth(req) {
  const m = /^Basic\s+([A-Za-z0-9+/=_-]+)$/.exec(req.headers.authorization || "");
  if (!m) return null;
  const text = Buffer.from(m[1], "base64").toString("utf8");
  const i = text.indexOf(":");
  return i < 0 ? null : [text.slice(0, i), text.slice(i + 1)];
}

/** Payment systems send the id from our link; a person may also type the order number by hand. */
async function findOrder(ref) {
  const s = String(ref ?? "").trim();
  if (/^\d{4,12}$/.test(s)) return Order.findOne({ number: Number(s) });
  return mongoose.isValidObjectId(s) && s.length === 24 ? Order.findById(s) : null;
}

/** Orders of the previous site have no status, but a payment started there must still go through. */
const acceptsPayment = (order) => orders.canPay(order) || (!order.status && ["pending", "processing"].includes(order.paymentStatus));

module.exports = { safeEqual, basicAuth, findOrder, acceptsPayment };
