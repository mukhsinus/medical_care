/** What the site has to know before anything is ordered. */
const express = require("express");
const orders = require("../lib/orders");
const payments = require("../lib/payments");
const login = require("../lib/login");

const router = express.Router();

router.get("/config", async (req, res) => {
  res.set("Cache-Control", "public, max-age=30");
  res.json({ minOrder: orders.minOrder(), payments: payments.available(), bot: await login.botName(), mail: login.mailReady() });
});

module.exports = router;
