/**
 * A stand-in for the payment pages, only for development (NODE_ENV=development and
 * PAYMENTS_MOCK=true). It sends the same signed messages as the real systems, so the
 * whole way of an order can be tried without money.
 */
const crypto = require("crypto");
const express = require("express");
const axios = require("axios");
const Order = require("../models/Order");
const payments = require("../lib/payments");
const { escapeHtml, money } = require("../lib/text");

const router = express.Router();
const base = () => `http://127.0.0.1:${process.env.PORT || 8090}/api`;

router.get("/pay", async (req, res) => {
  const order = await Order.findById(req.query.order);
  if (!order) return res.status(404).send("no order");
  const provider = escapeHtml(req.query.provider);
  const form = (result, label) =>
    `<form method="post" action="/mock/pay"><input type="hidden" name="provider" value="${provider}"><input type="hidden" name="order" value="${order._id}"><input type="hidden" name="result" value="${result}"><button>${label}</button></form>`;
  res.send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${provider}</title>
<style>body{font:18px system-ui;max-width:420px;margin:12vh auto;padding:0 20px}button{font:inherit;padding:14px 20px;margin:6px 0;width:100%}</style>
<h1>${provider}: проверка</h1><p>Заказ ${escapeHtml(order.number)}, ${money(order.amount)} сум. Денег здесь нет.</p>${form("ok", "Оплатить")}${form("cancel", "Отменить")}`);
});

const SEND = {
  async payme(order, ok) {
    const auth = { username: "Paycom", password: process.env.PAYCOM_MERCHANT_KEY || "" };
    const rpc = async (method, params) => {
      const { data } = await axios.post(`${base()}/paycom/webhook`, { jsonrpc: "2.0", id: 1, method, params }, { auth });
      if (data.error) throw new Error(JSON.stringify(data.error));
      return data.result;
    };
    const id = crypto.randomBytes(12).toString("hex");
    const main = { amount: order.amount * 100, account: { order_id: String(order._id) } };
    await rpc("CheckPerformTransaction", main);
    await rpc("CreateTransaction", { id, time: Date.now(), ...main });
    await (ok ? rpc("PerformTransaction", { id }) : rpc("CancelTransaction", { id, reason: 3 }));
  },
  async click(order, ok) {
    const p = { click_trans_id: String(Date.now()), service_id: process.env.CLICK_SERVICE_ID || "", merchant_trans_id: String(order._id), amount: order.amount.toFixed(2), sign_time: "2026-01-01 00:00:00", error: "0", error_note: "" };
    const send = async (action, prepare) => {
      const body = { ...p, action: String(action), ...(prepare ? { merchant_prepare_id: String(prepare) } : {}), error: action && !ok ? "-5017" : "0" };
      body.sign_string = crypto.createHash("md5").update(`${p.click_trans_id}${p.service_id}${process.env.CLICK_SECRET_KEY || ""}${p.merchant_trans_id}${prepare || ""}${p.amount}${action}${p.sign_time}`).digest("hex");
      return (await axios.post(`${base()}/payments/click/callback`, new URLSearchParams(body))).data;
    };
    const first = await send(0);
    if (first.error) throw new Error(first.error_note);
    await send(1, first.merchant_prepare_id);
  },
  async uzum(order, ok) {
    const auth = { username: process.env.UZUM_USERNAME || "", password: process.env.UZUM_PASSWORD || "" };
    const send = (name, body) => axios.post(`${base()}/uzum/${name}`, { serviceId: Number(process.env.UZUM_SERVICE_ID), timestamp: Date.now(), ...body }, { auth });
    const transId = crypto.randomUUID();
    const params = { account: { value: String(order._id) } };
    await send("check", { params });
    await send("create", { transId, params, amount: order.amount * 100 });
    await send(ok ? "confirm" : "reverse", { transId, paymentSource: "UZCARD", phone: "998900000000" });
  },
};

router.post("/pay", async (req, res) => {
  const order = await Order.findById(req.body.order);
  await SEND[req.body.provider](order, req.body.result === "ok");
  res.redirect(payments.orderUrl(order));
});

module.exports = router;
