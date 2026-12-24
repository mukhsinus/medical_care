const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
const mongoose = require("mongoose");
const { createApp } = require("./app");
const bot = require("./bot/index");

for (const name of ["JWT_SECRET", "MONGO_URI"]) {
  if (!process.env[name]) {
    console.error(`FATAL: ${name} is not set`);
    process.exit(1);
  }
}

const PORT = process.env.PORT || 8090;
const server = createApp().listen(PORT, "0.0.0.0", () => console.log(`Shop server is on port ${PORT}`));

process.on("uncaughtException", (error) => {
  console.error("[UNCAUGHT EXCEPTION]", error);
  process.exit(1);
});
process.on("unhandledRejection", (reason) => {
  // one lost message must not stop the shop
  console.error("[UNHANDLED REJECTION]", reason);
});

mongoose
  .connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000, socketTimeoutMS: 45000, retryWrites: true, w: "majority" })
  .then(() => {
    console.log("Database connected");
    if (process.env.TELEGRAM_BOT_POLLING !== "off") bot.start();
  })
  .catch((error) => {
    // the address of the database holds its password, so it is not printed
    console.error("FATAL: the database does not answer:", error.name);
    process.exit(1);
  });

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  setTimeout(() => process.exit(0), 10_000).unref();
  server.close();
  await bot.stop();
  await mongoose.disconnect().catch(() => {});
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
