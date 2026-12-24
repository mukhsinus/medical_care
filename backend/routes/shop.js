/** What the site has to know before anything is ordered. */
const express = require("express");
const orders = require("../lib/orders");
const payments = require("../lib/payments");
const login = require("../lib/login");
const { getCompany, isComplete, publicPart } = require("../lib/company");

const router = express.Router();

router.get("/config", async (req, res) => {
  res.set("Cache-Control", "public, max-age=30");
  const [bot, company] = await Promise.all([login.botName(), getCompany()]);
  res.json({
    minOrder: orders.minOrder(),
    payments: payments.available(),
    bot,
    mail: login.mailReady(),
    invoice: isComplete(company), // the PDF is an invoice, not just a request
    ...publicPart(company),
  });
});

module.exports = router;
