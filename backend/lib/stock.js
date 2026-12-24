/** Stock records and what the site shows from them. */
const Stock = require("../models/Stock");
const Order = require("../models/Order");
const catalog = require("./catalog");

const keyOf = (r) => catalog.variantId({ productId: r.productId, size: catalog.shortKey(r.size), color: catalog.shortKey(r.color) });

let cache = null;
const changed = () => {
  cache = null;
};

/** {"24|20g|": {q: 120, p: 3100}}: quantity, own price if it differs from the catalog, off = not for sale. */
async function publicStock() {
  if (cache && cache.until > Date.now()) return cache.data;
  const items = {};
  for (const r of await Stock.find().select("productId size color quantity price isAvailable").lean()) {
    const row = { q: Math.max(0, r.quantity || 0) };
    if (r.price != null) row.p = Math.round(r.price);
    if (r.isAvailable === false) row.off = true;
    items[keyOf(r)] = row;
  }
  cache = { data: { items }, until: Date.now() + 20_000 };
  return cache.data;
}

async function stockFor(productIds) {
  const map = new Map();
  for (const r of await Stock.find({ productId: { $in: [...new Set(productIds)] } }).lean()) map.set(keyOf(r), r);
  return map;
}

const filterFor = (item) => {
  const v = catalog.findVariant(item);
  return v && { productId: v.productId, size: catalog.fullSize(v.size), color: catalog.fullColor(v.color) };
};

/** Paid on the old site, which took the goods off the shelf itself. Here every payment leaves its date. */
const takenByOldSite = (order) => order.paymentStatus === "completed" && !order.paidAt;

/**
 * Take the goods of an order off the shelf, once, however many times it is called.
 * What was really taken is kept on every line, so a cancelled order gives back exactly that.
 */
async function deductStock(order) {
  if (takenByOldSite(order)) return false;
  const claimed = await Order.updateOne({ _id: order._id, stockDeducted: { $ne: true } }, { $set: { stockDeducted: true } });
  if (!claimed.modifiedCount) return false;
  const set = {};
  for (const [i, item] of order.items.entries()) {
    const filter = filterFor(item);
    if (!filter) continue;
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await Stock.findOne(filter).lean();
      const take = row ? Math.min(row.quantity || 0, item.quantity) : 0;
      if (!take) break;
      const done = await Stock.updateOne({ _id: row._id, quantity: row.quantity }, { $inc: { quantity: -take } });
      if (done.modifiedCount) {
        set[`items.${i}.deducted`] = take;
        break;
      }
    }
  }
  if (Object.keys(set).length) await Order.updateOne({ _id: order._id }, { $set: set });
  changed();
  return true;
}

async function returnStock(orderId) {
  const order = await Order.findOneAndUpdate({ _id: orderId, stockDeducted: true }, { $set: { stockDeducted: false } });
  if (!order) return false;
  const set = {};
  for (const [i, item] of order.items.entries()) {
    if (!item.deducted) continue;
    const filter = filterFor(item);
    if (filter) await Stock.updateOne(filter, { $inc: { quantity: item.deducted } });
    set[`items.${i}.deducted`] = 0;
  }
  if (Object.keys(set).length) await Order.updateOne({ _id: orderId }, { $set: set });
  changed();
  return true;
}

module.exports = { publicStock, stockFor, deductStock, returnStock, changed };
