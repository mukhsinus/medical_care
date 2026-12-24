/** Logging in: a short access token plus a refresh token that is exchanged on every use. */
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const RefreshToken = require("../models/RefreshToken");
const User = require("../models/User");
const { clientIp } = require("./clientIp");
const { isDev } = require("./env");

const ACCESS_TTL = "15m";
const REFRESH_MS = 30 * 24 * 3600 * 1000;
const GRACE_MS = 60 * 1000;
const COOKIE = "refreshToken";

const cookieOptions = () => ({
  httpOnly: true,
  secure: !isDev(),
  sameSite: isDev() ? "Lax" : "None", // the site and the server have different names
  path: "/",
});

const accessToken = (userId) => jwt.sign({ id: String(userId) }, process.env.JWT_SECRET, { expiresIn: ACCESS_TTL });

const oldAddress = (a) => (a ? [a.city, a.street, a.house].filter(Boolean).join(", ") : "");

const publicUser = (user) => ({
  id: String(user._id),
  name: user.name,
  phone: user.phone || "",
  email: user.email || "",
  role: user.role || "user",
  address: user.address,
  addressText: user.addressText || oldAddress(user.address),
  company: user.company || "",
  inn: user.inn || "",
  hasPassword: !!user.password,
  phoneVerified: !!user.phoneVerified,
  canSetPassword: !user.password || (!!user.passwordFreeUntil && user.passwordFreeUntil > new Date()),
});

async function saveRefreshToken(token, user, req) {
  await RefreshToken.create({
    token,
    userId: user._id,
    ip: clientIp(req),
    userAgent: String(req.get("User-Agent") || "").slice(0, 300),
    expiresAt: new Date(Date.now() + REFRESH_MS),
  });
  return token;
}
/** The next token is always the same for a given one: equal requests from two tabs get equal answers. */
const successor = (token) => crypto.createHmac("sha256", process.env.JWT_SECRET).update(`refresh:${token}`).digest("hex");

/** Log this browser in: sets the cookie and returns what the site keeps. */
async function open(res, user, req) {
  const refreshToken = await saveRefreshToken(crypto.randomBytes(32).toString("hex"), user, req);
  res.cookie(COOKIE, refreshToken, { ...cookieOptions(), maxAge: REFRESH_MS });
  return { accessToken: accessToken(user._id), refreshToken, user: publicUser(user) };
}

const tokenOf = (req) => (typeof req.body?.refreshToken === "string" && req.body.refreshToken) || req.cookies?.[COOKIE] || null;

/** Exchange the refresh token. Returns null when it is no longer good. */
async function refresh(req, res) {
  const value = tokenOf(req);
  if (!value) return null;
  const stored = await RefreshToken.findOne({ token: value, expiresAt: { $gt: new Date() } });
  const user = stored && (await User.findById(stored.userId));
  if (!user) return null;
  const next = successor(value);
  if (stored.replaced) {
    if (!(await RefreshToken.exists({ token: next }))) return null; // logged out since then
  } else {
    await saveRefreshToken(next, user, req).catch((err) => {
      if (err.code !== 11000) throw err; // the other tab was faster
    });
    await RefreshToken.updateOne({ _id: stored._id }, { $set: { replaced: true, expiresAt: new Date(Date.now() + GRACE_MS) } });
  }
  res.cookie(COOKIE, next, { ...cookieOptions(), maxAge: REFRESH_MS });
  return { accessToken: accessToken(user._id), refreshToken: next, user: publicUser(user) };
}

async function close(req, res) {
  const value = tokenOf(req);
  if (value) await RefreshToken.deleteMany({ token: { $in: [value, successor(value)] } });
  res.clearCookie(COOKIE, cookieOptions());
}

const closeAll = (userId) => RefreshToken.deleteMany({ userId });

module.exports = { open, refresh, close, closeAll, publicUser, oldAddress };
