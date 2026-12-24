const express = require("express");
const Stock = require("../models/Stock");
const stock = require("../lib/stock");
const catalog = require("../lib/catalog");

const router = express.Router();

/** Everything the site shows about stock and own prices, in one answer. */
router.get("/public", async (req, res) => {
  res.set("Cache-Control", "public, max-age=20");
  res.json(await stock.publicStock());
});

/* The addresses below serve the previous version of the site until it is replaced. */

const find = (productId, size, color) =>
  Stock.findOne({ productId: Number(productId), size: catalog.fullSize(catalog.shortKey(size)), color: catalog.fullColor(catalog.shortKey(color)) });

router.get("/check/:productId", async (req, res) => {
  if (!Number.isInteger(Number(req.params.productId))) return res.status(400).json({ error: "Invalid product ID" });
  const row = await find(req.params.productId, req.query.size, req.query.color);
  if (!row) return res.json({ available: false, quantity: 0, price: null, message: "Product not found" });
  const available = row.quantity > 0 && row.isAvailable;
  res.json({
    available,
    quantity: row.quantity,
    price: row.price != null ? row.price : null,
    minStockLevel: row.minStockLevel,
    message: available ? `${row.quantity} in stock` : "Out of stock",
  });
});

router.get("/catalog-prices", async (req, res) => {
  const ids = String(req.query.productIds || "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const rows = await Stock.find({ price: { $ne: null }, ...(ids.length ? { productId: { $in: ids } } : {}) }).lean();
  const byId = new Map();
  for (const r of rows) {
    const p = byId.get(r.productId) || { productId: r.productId, price: r.price, variantCount: 0 };
    p.price = Math.min(p.price, r.price);
    p.variantCount++;
    byId.set(r.productId, p);
  }
  res.json({ prices: [...byId.values()].sort((a, b) => a.productId - b.productId) });
});

router.post("/availability", async (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: "Request body must be an array" });
  res.json(
    await Promise.all(
      req.body.slice(0, 500).map(async (item) => {
        const row = await find(item?.productId, item?.size, item?.color);
        return {
          productId: item?.productId,
          color: item?.color,
          size: item?.size,
          available: !!row && row.quantity > 0 && row.isAvailable,
          quantity: row ? row.quantity : 0,
          price: row && row.price != null ? row.price : null,
        };
      })
    )
  );
});

module.exports = router;
