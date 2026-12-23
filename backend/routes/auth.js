const express = require("express");
const bcrypt = require("bcryptjs");
const login = require("../lib/login");
const session = require("../lib/session");
const telegram = require("../lib/telegram");
const sendEmail = require("../utils/sendEmail");
const User = require("../models/User");
const { ApiError } = require("../lib/errors");
const { limit } = require("../lib/rateLimit");
const { normalizePhone, formatPhone } = require("../lib/phone");
const { clean, escapeHtml } = require("../lib/text");
const { lang } = require("../lib/catalog");

const router = express.Router();
const MIN = 60_000;
const byPhone = (req) => normalizePhone(req.body?.phone);
const byName = (req) => String(req.body?.identifier || req.body?.nameOrEmail || req.body?.email || "").trim().toLowerCase();

const phoneOf = (req) => {
  const phone = normalizePhone(req.body?.phone);
  if (!phone) throw new ApiError(400, "BAD_PHONE", "Проверьте номер телефона");
  return phone;
};

/** Step one: the phone. The answer says which ways in this person has. */
router.post("/start", limit("start", 10 * MIN, 40), async (req, res) => {
  res.json(await login.options(phoneOf(req)));
});

/** Send a login code to Telegram, or give a link to the bot if we do not know the chat yet. */
router.post("/code", limit("code-ip", 10 * MIN, 20), limit("code", 10 * MIN, 5, byPhone), async (req, res) => {
  res.json(await login.requestCode(phoneOf(req), lang(req.body.locale)));
});

router.post("/verify", limit("verify", 10 * MIN, 40), async (req, res) => {
  const { user, isNew, passwordCleared } = await login.verifyCode(req.body || {});
  if (isNew) tellAboutNewUser(user);
  res.json({ ...(await session.open(res, user, req)), isNew, passwordCleared });
});

/** New account. A password is optional: without it the way back in is a code from Telegram. */
async function signup(req, res) {
  const phone = phoneOf(req);
  const name = clean(req.body.name, 120);
  if (name.length < 2) throw new ApiError(400, "NEED_NAME", "Напишите, как к вам обращаться");
  const { password } = req.body;
  if (password) login.checkPassword(password);
  if (await login.findByPhone(phone)) throw new ApiError(409, "PHONE_TAKEN", "Кабинет с этим номером уже есть, войдите");
  const user = await login.createUser({ name, phone, password, email: login.normalizeEmail(req.body.email) });
  tellAboutNewUser(user);
  res.status(201).json(await session.open(res, user, req));
}
router.post("/signup", limit("signup", 60 * MIN, 20), signup);
router.post("/register", limit("signup", 60 * MIN, 20), signup);

const tellAboutNewUser = (user) =>
  telegram.notifyManagers(`🆕 <b>Новый клиент</b>\n${escapeHtml(user.name)}, ${escapeHtml(formatPhone(user.phone))}`);

router.post("/login", limit("login-ip", 10 * MIN, 60), limit("login", 10 * MIN, 10, byName), async (req, res) => {
  const { identifier, nameOrEmail, email, phone, password } = req.body || {};
  const user = await login.findByIdentifier(phone || identifier || nameOrEmail || email);
  const ok = user && user.password && typeof password === "string" && (await bcrypt.compare(password, user.password));
  if (!ok) throw new ApiError(400, "BAD_PASSWORD", "Номер или пароль не подходят");
  await login.repairPhone(user);
  res.json(await session.open(res, user, req));
});

router.post("/refresh", async (req, res) => {
  const fresh = await session.refresh(req, res);
  if (!fresh) return res.status(401).json({ code: "NO_SESSION", message: "Войдите ещё раз" });
  res.json(fresh);
});

router.post("/logout", async (req, res) => {
  await session.close(req, res);
  res.json({ ok: true, message: "Вы вышли" });
});

/** A letter with a one-time link. The answer is the same whether the address is known or not. */
router.post("/forgot-password", limit("forgot", 10 * MIN, 5), async (req, res) => {
  if (!login.mailReady()) throw new ApiError(503, "NO_MAIL", "Почта не настроена, войдите через Telegram или напишите нам");
  const user = req.body?.phone ? await login.findByPhone(req.body.phone) : await login.findByIdentifier(req.body?.email);
  if (user && user.email) {
    const url = await login.makeLink(user, 60 * MIN, lang(req.body.locale));
    await sendEmail({
      to: user.email,
      subject: "Medicare: вход в кабинет",
      text: `Здравствуйте!\n\nЧтобы войти в кабинет и задать новый пароль, откройте ссылку. Она действует один час:\n${url}\n\nЕсли вы этого не просили, просто удалите письмо.`,
    });
  }
  res.json({ ok: true, message: "Если такой адрес есть, письмо уже отправлено" });
});

/** One-time link from a letter or from a manager: log in, a new password is optional. */
router.post("/link", limit("link", 10 * MIN, 20), async (req, res) => {
  const user = await login.useLink(req.body || {});
  res.json(await session.open(res, user, req));
});

router.post("/reset-password", limit("link", 10 * MIN, 20), async (req, res) => {
  const { id, token, password } = req.body || {};
  login.checkPassword(password);
  const user = await login.useLink({ id, token });
  user.password = await login.hash(password);
  user.passwordFreeUntil = undefined;
  await user.save();
  await session.closeAll(user._id);
  const opened = await session.open(res, user, req);
  res.json({ ...opened, token: opened.accessToken });
});

module.exports = router;
