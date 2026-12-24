/** Small in-memory limiter: enough for one server process, needs no extra service. */
const { clientIp } = require("./clientIp");

const buckets = new Map();

function hit(key, windowMs, max) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.until <= now) {
    b = { n: 0, until: now + windowMs };
    buckets.set(key, b);
  }
  b.n += 1;
  return b.n <= max ? 0 : Math.ceil((b.until - now) / 1000);
}

/** Express middleware. `by` returns what to count: the client's address by default. */
const limit = (name, windowMs, max, by = clientIp) => (req, res, next) => {
  const who = by(req);
  if (!who) return next();
  const wait = hit(`${name}:${who}`, windowMs, max);
  if (!wait) return next();
  res.set("Retry-After", String(wait));
  res.status(429).json({ code: "TOO_MANY", wait, message: "Слишком много попыток. Подождите немного и попробуйте снова." });
};

const reset = (key) => (key ? buckets.delete(key) : buckets.clear());

setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.until <= now) buckets.delete(k);
}, 60_000).unref();

module.exports = { limit, hit, reset };
