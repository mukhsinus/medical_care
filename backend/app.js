/** The shop server as an Express app. server.js starts it, the tests use it directly. */
const express = require("express");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const payme = require("./services/payme");
const { clientIp } = require("./lib/clientIp");
const { ApiError } = require("./lib/errors");
const { isDev } = require("./lib/env");
const payments = require("./lib/payments");

const ORIGINS = [
  "https://medicare.uz",
  "https://www.medicare.uz",
  "http://localhost:5173",
  "http://localhost:8080",
  "http://localhost:8081",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:8080",
];

function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // Railway stands in front; the client's address comes from lib/clientIp

  const allowed = new Set([...ORIGINS, process.env.FRONTEND_URL, ...(process.env.CORS_ORIGINS || "").split(",")].filter(Boolean).map((s) => s.trim().replace(/\/+$/, "")));
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || allowed.has(origin)),
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      maxAge: 86400,
    })
  );
  app.use((req, res, next) => {
    // orders and invoices are private; without no-store Cloudflare keeps answers of addresses such as invoice.pdf
    res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" });
    next();
  });
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: false, limit: "200kb" }));
  app.use(cookieParser());

  app.get("/api/health", (req, res) => {
    // `ip` is the caller's own address: when it is not, limits count everyone behind one proxy as one client
    res.json({ ok: true, env: process.env.NODE_ENV || "production", time: new Date().toISOString(), ip: clientIp(req) });
  });

  app.use("/api/auth", require("./routes/auth"));
  app.use("/api/user", require("./routes/user"));
  app.use("/api/shop", require("./routes/shop"));
  app.use("/api/stock", require("./routes/stock"));
  app.use("/api/orders", require("./routes/orders"));
  app.use("/api/payments", require("./routes/payment"));
  app.post("/api/paycom/webhook", payme.handler);
  app.use("/api/uzum", require("./services/uzum"));
  app.use("/api/admin", require("./routes/admin"));
  if (isDev() && payments.mock()) app.use("/mock", require("./routes/mock"));

  app.use((req, res) => res.status(404).json({ code: "NOT_FOUND", error: "Not Found", message: "Такого адреса нет" }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return res.end();
    if (err instanceof ApiError)
      return res.status(err.status).json({ code: err.code, message: err.message, error: err.message, ...err.extra });
    const badBody = err.type === "entity.parse.failed" || err.type === "entity.too.large";
    if (badBody && req.path.startsWith("/api/paycom"))
      return res.status(200).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error", data: null } });
    if (badBody) return res.status(400).json({ code: "BAD_BODY", message: "Не удалось прочитать запрос" });
    console.error("[ERROR]", req.method, req.path, err);
    res.status(500).json({ code: "SERVER", message: "На сервере что-то сломалось. Попробуйте ещё раз или позвоните нам", error: "Internal Server Error" });
  });
  return app;
}

module.exports = { createApp };
