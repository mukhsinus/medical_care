/** The personal account. */
const express = require("express");
const bcrypt = require("bcryptjs");
const auth = require("../middleware/auth");
const login = require("../lib/login");
const session = require("../lib/session");
const orders = require("../lib/orders");
const User = require("../models/User");
const Order = require("../models/Order");
const TelegramChat = require("../models/TelegramChat");
const { ApiError } = require("../lib/errors");
const { normalizePhone } = require("../lib/phone");
const { clean } = require("../lib/text");

const router = express.Router();
router.use(auth);

router.get("/me", async (req, res) => {
  const [bot, chat] = await Promise.all([login.botName(), TelegramChat.findOne({ phone: req.user.phone }).lean()]);
  res.json({ user: { ...session.publicUser(req.user), telegram: !!chat }, bot });
});

router.get("/orders", async (req, res) => {
  const list = await Order.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(500);
  res.json({ orders: list.map((o) => orders.viewOrder(o)) });
});

/** Only the fields that came are changed; an empty string clears a field. */
router.patch("/profile", async (req, res) => {
  const user = req.user;
  const body = req.body || {};
  const has = (key) => body[key] !== undefined && body[key] !== null;

  if (has("name")) {
    const name = clean(body.name, 120);
    if (name.length < 2) throw new ApiError(400, "NEED_NAME", "Напишите, как к вам обращаться");
    user.name = name;
  }
  if (has("email")) {
    user.email = login.normalizeEmail(body.email) || undefined;
    if (user.email && (await User.exists({ email: user.email, _id: { $ne: user._id } }))) throw new ApiError(409, "EMAIL_TAKEN", "Эта почта уже занята");
  }
  if (has("phone")) {
    const phone = normalizePhone(body.phone);
    if (!phone) throw new ApiError(400, "BAD_PHONE", "Проверьте номер телефона");
    if (phone !== normalizePhone(user.phone)) {
      const other = await login.findByPhone(phone);
      if (other && String(other._id) !== String(user._id))
        throw new ApiError(409, "PHONE_TAKEN", "Этот номер уже занят другим кабинетом");
      user.phoneVerified = false; // the new number has to be confirmed again
    }
    user.phone = phone;
  }
  if (has("company")) user.company = clean(body.company, 200) || undefined;
  if (has("inn")) user.inn = clean(body.inn, 20).replace(/\D/g, "") || undefined;
  if (has("addressText")) user.addressText = clean(body.addressText, 400) || undefined;
  if (body.address && typeof body.address === "object") {
    // the form of the old site: four separate fields
    for (const key of ["house", "street", "city", "zip"])
      if (body.address[key] !== undefined) user.set(`address.${key}`, clean(body.address[key], 200) || undefined);
    user.addressText = session.oldAddress(user.address) || undefined;
  }

  try {
    await user.save();
  } catch (err) {
    if (err.code !== 11000) throw err;
    if (err.keyPattern && err.keyPattern.phone) throw new ApiError(409, "PHONE_TAKEN", "Этот номер уже занят другим кабинетом");
    throw new ApiError(409, "EMAIL_TAKEN", "Эта почта уже занята");
  }
  res.json({ user: { ...session.publicUser(user), _id: String(user._id) } });
});

/**
 * Set or change the password. The old one is asked for unless there is none, or the
 * person has just come in with a code or a one-time link.
 */
router.patch("/password", async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  login.checkPassword(newPassword);
  const user = req.user;
  if (!session.publicUser(user).canSetPassword) {
    const ok = typeof currentPassword === "string" && (await bcrypt.compare(currentPassword, user.password));
    if (!ok) throw new ApiError(400, "BAD_PASSWORD", "Старый пароль не подходит");
  }
  user.password = await login.hash(newPassword);
  user.passwordFreeUntil = undefined;
  await user.save();
  // everybody else who was logged in with the old password is out, this browser stays
  await session.closeAll(user._id);
  res.json({ message: "Пароль сохранён", ...(await session.open(res, user, req)) });
});

module.exports = router;
