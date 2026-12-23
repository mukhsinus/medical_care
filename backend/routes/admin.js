/** Everything for managers: orders, stock, clients, company details, Telegram chats. */
const express = require("express");
const mongoose = require("mongoose");
const auth = require("../middleware/auth");
const adminOnly = require("../middleware/adminAuth");
const catalog = require("../lib/catalog");
const company = require("../lib/company");
const login = require("../lib/login");
const orders = require("../lib/orders");
const session = require("../lib/session");
const stock = require("../lib/stock");
const { normalizePhone } = require("../lib/phone");
const { clean } = require("../lib/text");
const { ApiError } = require("../lib/errors");
const User = require("../models/User");
const Stock = require("../models/Stock");
const Order = require("../models/Order");
const BotChannel = require("../models/BotChannel");

const router = express.Router();
router.use(auth, adminOnly);

const paging = (req, size) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || size));
  return { page, limit, skip: (page - 1) * limit };
};
const pages = ({ page, limit }, total) => ({ total, page, limit, pages: Math.ceil(total / limit) });
const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const checkId = (id) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, "NOT_FOUND", "Не найдено");
  return id;
};
const noSecrets = "-password -resetPasswordToken -resetPasswordExpires";

/* ---------------------------------------------------------------- orders */

/** Orders of the previous site have no status, only what happened with the payment. */
const STATUS_FILTER = {
  new: { status: "new" },
  confirmed: { $or: [{ status: "confirmed" }, { status: null, paymentStatus: "completed" }] },
  shipped: { status: "shipped" },
  delivered: { status: "delivered" },
  cancelled: { $or: [{ status: "cancelled" }, { status: null, paymentStatus: { $in: ["cancelled", "failed", "refunded"] } }] },
  unfinished: { status: null, paymentStatus: { $in: ["pending", "processing"] } },
};

function searchFilter(q) {
  const text = clean(q, 100);
  if (!text) return null;
  const re = { $regex: literal(text), $options: "i" };
  const or = [{ "customer.fullName": re }, { "customer.company": re }, { "customer.address": re }];
  const digits = text.replace(/\D/g, "");
  if (/^\d{4,9}$/.test(text)) or.push({ number: Number(text) });
  if (digits.length >= 4) or.push({ "customer.phone": { $regex: digits.split("").join("\\D*") } });
  if (/^[a-f0-9]{24}$/i.test(text)) or.push({ _id: text });
  return { $or: or };
}

router.get("/orders", async (req, res) => {
  const p = paging(req, 30);
  const search = searchFilter(req.query.q);
  const byStatus = STATUS_FILTER[req.query.status];
  const filter = { $and: [byStatus || {}, search || {}] };
  const [list, total, ...counts] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit),
    Order.countDocuments(filter),
    ...Object.values(STATUS_FILTER).map((f) => Order.countDocuments(search ? { $and: [f, search] } : f)),
  ]);
  res.json({
    orders: list.map((o) => orders.viewOrder(o, { manager: true })),
    counts: Object.fromEntries(Object.keys(STATUS_FILTER).map((k, i) => [k, counts[i]])),
    pagination: pages(p, total),
  });
});

const orderById = async (id) => {
  const order = await Order.findById(checkId(id));
  if (!order) throw new ApiError(404, "NO_ORDER", "Заказ не найден");
  return order;
};

router.get("/orders/:id", async (req, res) => {
  res.json({ order: orders.viewOrder(await orderById(req.params.id), { manager: true }) });
});

/** Change the status, mark an invoice as paid or not, keep a note for the team. */
router.patch("/orders/:id", async (req, res) => {
  let order = await orderById(req.params.id);
  const { status, paid, managerNote } = req.body || {};
  const who = { by: "manager", note: req.user.name };

  if (managerNote !== undefined) await Order.updateOne({ _id: order._id }, { $set: { managerNote: clean(managerNote, 2000) } });

  if (typeof paid === "boolean" && paid !== orders.isPaid(order)) {
    if (order.providerTransactionId)
      throw new ApiError(409, "PAID_ONLINE", "Оплату и возврат через Payme, Click или Uzum отмечает сама платёжная система");
    if (paid) await orders.markPaid({ _id: order._id, paymentStatus: order.paymentStatus }, { paymentProvider: "invoice", callbackVerified: false }, {}, who);
    else
      await Order.updateOne(
        { _id: order._id },
        { $set: { paymentStatus: "pending" }, $unset: { paidAt: 1 }, $push: { history: { status: "unpaid", ...who, at: new Date() } } }
      );
  }

  if (status !== undefined) {
    if (!["new", "confirmed", "shipped", "delivered", "cancelled"].includes(status)) throw new ApiError(400, "BAD_STATUS", "Такого статуса нет");
    order = await orderById(req.params.id);
    if (status !== order.status) {
      order = await orders.setStatus(order, status, who);
      orders.notifyClient(order, status);
    }
  }
  res.json({ order: orders.viewOrder(await orderById(req.params.id), { manager: true }) });
});

/* ---------------------------------------------------------------- stock */

/** All variants of the catalog with what is known about them, one row each. */
router.get("/stock/table", async (req, res) => {
  const known = new Map();
  for (const r of await Stock.find().lean())
    known.set(catalog.variantId({ productId: r.productId, size: catalog.shortKey(r.size), color: catalog.shortKey(r.color) }), r);
  res.json({
    rows: catalog.allVariants().map((v) => {
      const r = known.get(v.id);
      return {
        id: v.id,
        name: catalog.variantName(v, "ru"),
        section: v.product.section,
        unit: v.unit,
        catalogPrice: v.price,
        price: r && r.price != null ? r.price : null,
        quantity: r ? r.quantity : null, // null: nobody has filled it in yet
        isAvailable: r ? r.isAvailable !== false : true,
        fiscal: !!v.ikpu,
      };
    }),
  });
});

/** Save many rows at once: the table in the admin page and a list from Excel both come here. */
router.put("/stock/bulk", async (req, res) => {
  const rows = req.body && req.body.rows;
  if (!Array.isArray(rows) || !rows.length) throw new ApiError(400, "EMPTY", "Нет строк для сохранения");
  const problems = [];
  const work = [];
  for (const row of rows.slice(0, 2000)) {
    const [productId, size, color] = String((row && row.id) || "").split("|");
    const v = catalog.findVariant({ productId, size, color });
    const set = { updatedBy: req.user._id };
    if (!v) {
      problems.push({ id: row && row.id, problem: "нет такого товара" });
      continue;
    }
    const whole = (x) => Number.isInteger(x) && x >= 0 && x <= 100_000_000;
    if (row.quantity !== undefined) {
      if (!whole(row.quantity)) {
        problems.push({ id: v.id, problem: "остаток должен быть целым числом" });
        continue;
      }
      set.quantity = row.quantity;
    }
    if (row.price !== undefined) {
      if (row.price !== null && !(whole(row.price) && row.price > 0)) {
        problems.push({ id: v.id, problem: "цена должна быть целым числом больше нуля" });
        continue;
      }
      set.price = row.price === v.price ? null : row.price; // the catalog price needs no copy
    }
    if (typeof row.isAvailable === "boolean") set.isAvailable = row.isAvailable;
    set.productName = catalog.variantName(v, "ru");
    work.push({
      updateOne: {
        filter: { productId: v.productId, size: catalog.fullSize(v.size), color: catalog.fullColor(v.color) },
        update: { $set: set, $setOnInsert: { createdBy: req.user._id, minStockLevel: 10, ...(set.quantity === undefined ? { quantity: 0 } : {}), ...(set.isAvailable === undefined ? { isAvailable: true } : {}) } },
        upsert: true,
      },
    });
  }
  if (work.length) await Stock.bulkWrite(work, { ordered: false });
  stock.changed();
  res.json({ saved: work.length, problems });
});

/* The four addresses below serve the previous admin page until it is replaced. */

router.get("/stock", async (req, res) => {
  const p = paging(req, 50);
  const [rows, total] = await Promise.all([Stock.find().sort({ productName: 1 }).skip(p.skip).limit(p.limit), Stock.countDocuments()]);
  res.json({ stock: rows, pagination: pages(p, total) });
});

const variantFilter = (productId, { size, color }) => ({ productId: parseInt(productId, 10), color: color || null, size: size || null });

router.post("/stock", async (req, res) => {
  const { productId, productName, quantity, minStockLevel, isAvailable, color, size, price } = req.body || {};
  if (!productId || !productName) return res.status(400).json({ error: "productId and productName are required" });
  if (await Stock.exists(variantFilter(productId, { size, color })))
    return res.status(400).json({ error: "Stock entry already exists for this product variant" });
  const row = await Stock.create({
    ...variantFilter(productId, { size, color }),
    productName,
    quantity: quantity || 0,
    price: price != null ? price : null,
    minStockLevel: minStockLevel || 10,
    isAvailable: isAvailable !== false,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });
  stock.changed();
  res.status(201).json({ message: "Stock entry created", stock: row });
});

router.put("/stock/:productId", async (req, res) => {
  const row = await Stock.findOne(variantFilter(req.params.productId, req.query));
  if (!row) return res.status(404).json({ error: "Stock entry not found" });
  for (const key of ["quantity", "price", "minStockLevel", "isAvailable", "notes"]) if (req.body[key] !== undefined) row[key] = req.body[key];
  row.updatedBy = req.user._id;
  await row.save();
  stock.changed();
  res.json({ message: "Stock updated successfully", stock: row });
});

router.delete("/stock/:productId", async (req, res) => {
  const row = await Stock.findOneAndDelete(variantFilter(req.params.productId, req.query));
  if (!row) return res.status(404).json({ error: "Stock entry not found" });
  stock.changed();
  console.log("[STOCK] deleted by", String(req.user._id), row.productId, row.size, row.color, "quantity", row.quantity);
  res.json({ message: "Stock entry deleted successfully" });
});

/* ---------------------------------------------------------------- clients */

router.get("/users", async (req, res) => {
  const p = paging(req, 20);
  const text = clean(req.query.q, 100);
  const digits = text.replace(/\D/g, "");
  const re = { $regex: literal(text), $options: "i" };
  const filter = text
    ? { $or: [{ name: re }, { email: re }, { company: re }, ...(digits.length >= 4 ? [{ phone: { $regex: digits.split("").join("\\D*") } }] : [])] }
    : {};
  const [users, total] = await Promise.all([
    User.find(filter).select(noSecrets).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit),
    User.countDocuments(filter),
  ]);
  res.json({ users, pagination: pages(p, total) });
});

router.get("/users/:id", async (req, res) => {
  const user = await User.findById(checkId(req.params.id)).select(noSecrets);
  if (!user) return res.status(404).json({ error: "User not found" });
  const list = await Order.find({ userId: user._id }).sort({ createdAt: -1 });
  res.json({
    user,
    orders: list,
    list: list.map((o) => orders.viewOrder(o, { manager: true })),
    summary: {
      totalOrders: list.length,
      totalSpent: list.filter(orders.isPaid).reduce((sum, o) => sum + (o.amount || 0), 0),
      lastOrderDate: list.length ? list[0].createdAt || list[0].date : null,
      completedOrders: list.filter(orders.isPaid).length,
      pendingOrders: list.filter((o) => orders.statusOf(o) === "new").length,
    },
  });
});

router.put("/users/:id", async (req, res) => {
  const user = await User.findById(checkId(req.params.id));
  if (!user) throw new ApiError(404, "NOT_FOUND", "Клиент не найден");
  const { name, phone, email, role, address, addressText } = req.body || {};
  if (role && !["user", "admin"].includes(role)) throw new ApiError(400, "BAD_ROLE", "Права бывают только user или admin");
  if (role && role !== "admin" && String(user._id) === req.userId) throw new ApiError(400, "OWN_ROLE", "Нельзя снять права администратора с себя");
  if (phone) {
    const normal = normalizePhone(phone);
    if (!normal) throw new ApiError(400, "BAD_PHONE", "Проверьте номер телефона");
    const other = await login.findByPhone(normal);
    if (other && String(other._id) !== String(user._id)) throw new ApiError(409, "PHONE_TAKEN", "Этот номер уже занят другим кабинетом");
    if (normal !== normalizePhone(user.phone)) user.phoneVerified = false;
    user.phone = normal;
  }
  if (email !== undefined) {
    user.email = login.normalizeEmail(email) || undefined;
    if (user.email && (await User.exists({ email: user.email, _id: { $ne: user._id } }))) throw new ApiError(409, "EMAIL_TAKEN", "Эта почта уже занята");
  }
  if (name) user.name = clean(name, 120);
  if (role) user.role = role;
  if (address) user.address = address;
  if (addressText !== undefined) user.addressText = clean(addressText, 400) || undefined;
  try {
    await user.save();
  } catch (err) {
    if (err.code !== 11000) throw err;
    throw new ApiError(409, "EMAIL_TAKEN", "Эта почта уже занята");
  }
  res.json({ message: "User updated successfully", user: await User.findById(user._id).select(noSecrets) });
});

router.delete("/users/:id", async (req, res) => {
  if (req.params.id === req.userId) return res.status(400).json({ error: "Cannot delete your own account" });
  const user = await User.findByIdAndDelete(checkId(req.params.id));
  if (!user) return res.status(404).json({ error: "User not found" });
  await session.closeAll(user._id);
  res.json({ message: "User deleted successfully" });
});

/** For a client who cannot get in: a link that works once within a day. */
router.post("/users/:id/login-link", async (req, res) => {
  const user = await User.findById(checkId(req.params.id));
  if (!user) return res.status(404).json({ error: "User not found" });
  if (user.role === "admin" && String(user._id) !== req.userId) throw new ApiError(403, "ADMIN_LINK", "Ссылку для другого администратора выдать нельзя");
  res.json({ url: await login.makeLink(user, 24 * 3600 * 1000, catalog.lang(req.body?.locale)) });
});

/* ---------------------------------------------------------------- settings */

router.get("/company", async (req, res) => {
  const value = await company.getCompany();
  res.json({ company: value, complete: company.isComplete(value) });
});
router.put("/company", async (req, res) => {
  const value = await company.saveCompany(req.body, req.user._id);
  res.json({ company: value, complete: company.isComplete(value) });
});

router.get("/telegram", async (req, res) => {
  const chats = await BotChannel.find().lean();
  res.json({ bot: await login.botName(), chats: chats.map((c) => ({ chatId: c.chatId, title: c.title || "", type: c.type })) });
});
router.delete("/telegram/:chatId", async (req, res) => {
  await BotChannel.deleteOne({ chatId: String(req.params.chatId) });
  res.json({ ok: true });
});

module.exports = router;
