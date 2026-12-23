/**
 * Who is this phone number and how can they get in: by password, by a code from the
 * Telegram bot, or by a one-time link (from a letter or from a manager).
 */
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Order = require("../models/Order");
const LoginRequest = require("../models/LoginRequest");
const TelegramChat = require("../models/TelegramChat");
const BotLease = require("../models/BotLease");
const telegram = require("./telegram");
const session = require("./session");
const { ApiError } = require("./errors");
const { siteUrl } = require("./env");
const { normalizePhone, phoneForms } = require("./phone");
const { clean } = require("./text");

const MINUTE = 60_000;
const CODE_TTL = 5 * MINUTE;
const MAX_TRIES = 5;
const MAX_FAILS_A_DAY = 30;
const PASSWORD_MIN = 6;

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

/* ---------------------------------------------------------------- people */

/** Old records keep phones the way they were typed, so spaces and brackets are ignored. */
async function findByPhone(input) {
  const phone = normalizePhone(input);
  if (!phone) return null;
  const exact = await User.findOne({ phone });
  if (exact) return exact;
  for (const form of phoneForms(phone)) {
    const digits = form.replace(/\D/g, "");
    const user = await User.findOne({ phone: { $regex: `^\\D*${digits.split("").join("\\D*")}\\D*$` } });
    if (user) return user;
  }
  return null;
}

/** The old site kept addresses the way they were typed, with capital letters too. */
async function findByEmail(value, exceptId) {
  const email = clean(value, 200).toLowerCase();
  if (!email) return null;
  const others = exceptId ? { _id: { $ne: exceptId } } : {};
  const pattern = `^${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
  return (await User.findOne({ email, ...others })) || User.findOne({ email: { $regex: pattern, $options: "i" }, ...others });
}

/** Bring an old record to the common form when its owner logs in. */
async function repairPhone(user) {
  const phone = normalizePhone(user.phone);
  if (phone && phone !== user.phone) await User.updateOne({ _id: user._id }, { $set: { phone } }).catch(() => {});
}

const checkPassword = (password) => {
  if (typeof password !== "string" || password.length < PASSWORD_MIN)
    throw new ApiError(400, "SHORT_PASSWORD", `Пароль: не меньше ${PASSWORD_MIN} знаков`);
  if (password.length > 200) throw new ApiError(400, "SHORT_PASSWORD", "Слишком длинный пароль");
};
const hash = (password) => bcrypt.hash(password, 10);

async function createUser({ name, phone, password, email, address, company, inn, verified = false }) {
  if (email && (await findByEmail(email))) throw new ApiError(409, "EMAIL_TAKEN", "Эта почта уже занята");
  const user = new User({
    name: clean(name, 120),
    phone,
    password: password ? await hash(password) : undefined,
    email: email || undefined,
    addressText: clean(address, 400) || undefined,
    company: clean(company, 200) || undefined,
    inn: clean(inn, 20) || undefined,
    phoneVerified: verified,
  });
  try {
    return await user.save();
  } catch (err) {
    if (err.code !== 11000) throw err;
    const taken = err.keyPattern && err.keyPattern.email ? "EMAIL_TAKEN" : "PHONE_TAKEN";
    throw new ApiError(409, taken, taken === "EMAIL_TAKEN" ? "Эта почта уже занята" : "Кабинет с этим номером уже есть");
  }
}

const normalizeEmail = (value) => {
  const email = clean(value, 200).toLowerCase();
  if (!email) return "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new ApiError(400, "BAD_EMAIL", "Проверьте адрес почты");
  return email;
};

/** Login by phone, by email or, as before, by a name that only one person has. */
async function findByIdentifier(value) {
  const id = clean(value, 200);
  if (!id) return null;
  if (id.includes("@")) return findByEmail(id);
  const byPhone = await findByPhone(id);
  if (byPhone) return byPhone;
  const same = await User.find({ name: id }).limit(2);
  return same.length === 1 ? same[0] : null;
}

/* ---------------------------------------------------------------- telegram */

let leaseCache = { until: 0, name: null };
/** Name of the bot while it is really listening, otherwise null: a dead bot is never offered. */
async function botName() {
  if (leaseCache.until > Date.now()) return leaseCache.name;
  const lease = await BotLease.findById("poller").lean();
  const name = lease && lease.until > new Date() && lease.username ? lease.username : null;
  leaseCache = { until: Date.now() + 10_000, name };
  return name;
}
const forgetBotName = () => {
  leaseCache = { until: 0, name: null };
};

const mailReady = () => !!process.env.MAIL_HOST && !/mailtrap/i.test(process.env.MAIL_HOST);
const maskEmail = (email) => email.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + "•".repeat(Math.min(6, Math.max(2, b.length))) + c);

async function options(phone) {
  const [user, bot, chat] = await Promise.all([findByPhone(phone), botName(), TelegramChat.findOne({ phone }).lean()]);
  return {
    phone,
    known: !!user,
    hasPassword: !!(user && user.password),
    telegram: !!bot,
    telegramKnown: !!(bot && chat), // the code comes at once, without opening the bot
    email: user && user.email && mailReady() ? maskEmail(user.email) : null,
  };
}

async function requestCode(phone, locale) {
  const bot = await botName();
  if (!bot) throw new ApiError(503, "NO_TELEGRAM", "Вход через Telegram сейчас не работает");
  const recent = await LoginRequest.find({ phone, createdAt: { $gt: new Date(Date.now() - 24 * 60 * MINUTE) } })
    .select("tries usedAt")
    .lean();
  const fails = recent.reduce((n, r) => n + r.tries - (r.usedAt ? 1 : 0), 0);
  if (fails >= MAX_FAILS_A_DAY) throw new ApiError(429, "TOO_MANY", "Слишком много неверных кодов. Попробуйте завтра");

  const id = crypto.randomBytes(15).toString("base64url");
  const request = await LoginRequest.create({ _id: id, phone, locale, expiresAt: new Date(Date.now() + 10 * MINUTE) });
  const chat = await TelegramChat.findOne({ phone });
  let sent = false;
  if (chat) sent = await sendCode(request, chat.chatId).then(() => true).catch(() => false);
  return { request: id, sent, link: `https://t.me/${bot}?start=l_${id}`, bot };
}

const CODE_TEXT = {
  ru: (c) => `Код для входа на medicare.uz: <code>${c}</code>\n\nВведите его на сайте. Никому не сообщайте.`,
  uz: (c) => `medicare.uz saytiga kirish kodi: <code>${c}</code>\n\nUni saytga kiriting. Hech kimga aytmang.`,
  en: (c) => `Your medicare.uz login code: <code>${c}</code>\n\nType it on the site. Do not share it.`,
};

/** The code goes only to a chat whose phone number equals the one typed on the site. */
async function sendCode(request, chatId, extra) {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const saved = await LoginRequest.updateOne(
    { _id: request._id, usedAt: null },
    { $set: { codeHash: sha(request._id + code), sentAt: new Date(), expiresAt: new Date(Date.now() + CODE_TTL) } }
  );
  if (!saved.matchedCount) throw new Error("login request is gone");
  await telegram.send(chatId, (CODE_TEXT[request.locale] || CODE_TEXT.ru)(code), extra);
}

/** Check the code and give back the account, making it when the phone is new. */
async function verifyCode({ request, code, name }) {
  const id = clean(request, 64);
  const digits = clean(code, 20).replace(/\D/g, "");
  const now = new Date();
  const found = await LoginRequest.findOneAndUpdate(
    { _id: id, usedAt: null, codeHash: { $ne: null }, expiresAt: { $gt: now }, tries: { $lt: MAX_TRIES } },
    { $inc: { tries: 1 } },
    { returnDocument: "after" }
  );
  if (!found) throw new ApiError(400, "CODE_EXPIRED", "Код больше не действует, запросите новый");
  if (sha(id + digits) !== found.codeHash)
    throw new ApiError(400, "BAD_CODE", "Код не подходит", { left: MAX_TRIES - found.tries });
  const used = await LoginRequest.updateOne({ _id: id, usedAt: null }, { $set: { usedAt: now } });
  if (!used.modifiedCount) throw new ApiError(400, "CODE_EXPIRED", "Код больше не действует, запросите новый");

  let user = await findByPhone(found.phone);
  const isNew = !user;
  let passwordCleared = false;
  if (!user) {
    user = await createUser({ name: clean(name, 120) || "Клиент", phone: found.phone, verified: true });
  } else if (!user.phoneVerified) {
    // Until now anybody could have signed up with this number. The owner has come:
    // the password and the logins made before the number was confirmed stop working.
    passwordCleared = !!user.password;
    user.password = undefined;
    user.phoneVerified = true;
    await session.closeAll(user._id);
  }
  user.phone = found.phone;
  user.passwordFreeUntil = new Date(Date.now() + 30 * MINUTE);
  await user.save();
  await Order.updateMany({ userId: null, "customer.phone": found.phone }, { $set: { userId: user._id, isGuest: false } });
  return { user, isNew, passwordCleared };
}

/** Remember which phone a chat belongs to. The newest owner of the number wins. */
async function linkChat({ chatId, phone, locale }) {
  await TelegramChat.updateMany({ phone, chatId: { $ne: String(chatId) } }, { $unset: { phone: 1 } });
  return TelegramChat.findOneAndUpdate(
    { chatId: String(chatId) },
    { $set: { phone, ...(locale ? { locale } : {}) } },
    { upsert: true, returnDocument: "after" }
  );
}

/* ---------------------------------------------------------------- one-time link */

async function makeLink(user, ttl, locale = "ru") {
  const token = crypto.randomBytes(32).toString("hex");
  await User.updateOne(
    { _id: user._id },
    { $set: { resetPasswordToken: sha(token), resetPasswordExpires: new Date(Date.now() + ttl) } }
  );
  return `${siteUrl()}/${locale}/reset-password?token=${token}&id=${user._id}`;
}

async function useLink({ id, token }) {
  if (typeof id !== "string" || typeof token !== "string" || !/^[a-f0-9]{24}$/i.test(id))
    throw new ApiError(400, "LINK_EXPIRED", "Ссылка больше не действует");
  const user = await User.findOneAndUpdate(
    { _id: id, resetPasswordToken: sha(token), resetPasswordExpires: { $gt: new Date() } },
    { $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 }, $set: { passwordFreeUntil: new Date(Date.now() + 30 * MINUTE) } },
    { returnDocument: "after" }
  );
  if (!user) throw new ApiError(400, "LINK_EXPIRED", "Ссылка больше не действует");
  return user;
}

module.exports = {
  PASSWORD_MIN,
  findByPhone,
  findByEmail,
  findByIdentifier,
  repairPhone,
  createUser,
  checkPassword,
  hash,
  normalizeEmail,
  options,
  botName,
  forgetBotName,
  mailReady,
  maskEmail,
  requestCode,
  sendCode,
  verifyCode,
  linkChat,
  makeLink,
  useLink,
};
