const jwt = require("jsonwebtoken");
const User = require("../models/User");

function bearer(req) {
  const h = req.headers.authorization || "";
  if (h.startsWith("Bearer ")) return h.slice(7).trim();
  return req.cookies?.[process.env.COOKIE_NAME || "token"] || null;
}

/** Sets req.userId and req.user, or answers 401: then the site asks for a new access token and repeats. */
async function readUser(req, res, required, next) {
  const token = bearer(req);
  if (!token) {
    if (!required) return next();
    return res.status(401).json({ code: "NO_SESSION", message: "Войдите в кабинет" });
  }
  let id;
  try {
    id = jwt.verify(token, process.env.JWT_SECRET).id;
  } catch {
    return res.status(401).json({ code: "SESSION_EXPIRED", message: "Войдите ещё раз" });
  }
  const user = await User.findById(id);
  if (!user) return res.status(401).json({ code: "NO_SESSION", message: "Войдите ещё раз" });
  req.userId = String(user._id);
  req.user = user;
  next();
}

const auth = (req, res, next) => readUser(req, res, true, next);
/** For pages open to everybody. A stale token still gets 401, or an order would silently lose its owner. */
auth.optional = (req, res, next) => readUser(req, res, false, next);

module.exports = auth;
