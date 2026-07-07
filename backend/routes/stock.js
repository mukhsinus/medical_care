/**
 * Stock Routes
 * Check availability and get stock information
 */

const express = require("express");
const router = express.Router();

const Stock = require("../models/Stock");

/**
 * GET /api/stock/check/:productId
 * Check if a product variant is in stock
 *
 * Query params:
 * - color: Color variant (optional)
 * - size: Size variant (optional)
 *
 * Response: { available: boolean, quantity: number, message: string }
 */
router.get("/check/:productId", async (req, res) => {
  try {
    const { productId } = req.params;
    const { color = null, size = null } = req.query;

    const productIdNum = Number(productId);
    if (isNaN(productIdNum)) {
      return res.status(400).json({ error: "Invalid product ID" });
    }

    const stock = await Stock.findOne({
      productId: productIdNum,
      color: color === "null" || color === "" ? null : color,
      size: size === "null" || size === "" ? null : size,
    });

    if (!stock) {
      return res.json({
        available: false,
        quantity: 0,
        price: null,
        message: "Product not found",
      });
    }

    const available = stock.quantity > 0 && stock.isAvailable;

    return res.json({
      available,
      quantity: stock.quantity,
      price: stock.price != null ? stock.price : null,
      minStockLevel: stock.minStockLevel,
      message: available
        ? `${stock.quantity} in stock`
        : "Out of stock",
    });
  } catch (err) {
    console.error("[STOCK CHECK]", err.message);
    res.status(500).json({ error: "Failed to check stock" });
  }
});

/**
 * GET /api/stock/catalog-prices
 * Return the current catalog price for each product from stock records.
 *
 * Query params:
 * - productIds: Optional comma-separated list of product IDs to limit the response
 *
 * Response: { prices: [{ productId, price, variantCount }] }
 */
router.get("/catalog-prices", async (req, res) => {
  try {
    const productIds = String(req.query.productIds || "")
      .split(",")
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0);

    const matchStage = {
      price: { $ne: null },
    };

    if (productIds.length > 0) {
      matchStage.productId = { $in: productIds };
    }

    const prices = await Stock.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: "$productId",
          price: { $min: "$price" },
          variantCount: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          productId: "$_id",
          price: 1,
          variantCount: 1,
        },
      },
      { $sort: { productId: 1 } },
    ]);

    res.json({ prices });
  } catch (err) {
    console.error("[STOCK CATALOG PRICES]", err.message);
    res.status(500).json({ error: "Failed to fetch catalog prices" });
  }
});

/**
 * GET /api/stock/availability
 * Batch check availability for multiple products
 *
 * POST body:
 * [
 *   { productId: 1, color: null, size: "variants.sizes.1ml" },
 *   { productId: 2, color: "variants.colors.red", size: null },
 *   ...
 * ]
 */
router.post("/availability", async (req, res) => {
  try {
    const items = req.body;

    if (!Array.isArray(items)) {
      return res.status(400).json({ error: "Request body must be an array" });
    }

    const results = await Promise.all(
      items.map(async (item) => {
        try {
          const stock = await Stock.findOne({
            productId: Number(item.productId),
            color: item.color || null,
            size: item.size || null,
          });

          const available = stock ? stock.quantity > 0 && stock.isAvailable : false;
          const quantity = stock ? stock.quantity : 0;

          return {
            productId: item.productId,
            color: item.color,
            size: item.size,
            available,
            quantity,
            price: stock && stock.price != null ? stock.price : null,
          };
        } catch (err) {
          console.error("[STOCK BATCH CHECK]", err.message);
          return {
            productId: item.productId,
            color: item.color,
            size: item.size,
            available: false,
            quantity: 0,
            price: null,
            error: err.message,
          };
        }
      })
    );

    res.json(results);
  } catch (err) {
    console.error("[STOCK AVAILABILITY]", err.message);
    res.status(500).json({ error: "Failed to check availability" });
  }
});

module.exports = router;
