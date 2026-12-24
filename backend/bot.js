/** The bot on its own, without the shop server: node bot.js */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
const mongoose = require("mongoose");
const bot = require("./bot/index");

if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.MONGO_URI) {
  console.error("TELEGRAM_BOT_TOKEN and MONGO_URI are required");
  process.exit(1);
}

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => bot.start())
  .catch((e) => {
    console.error("The database does not answer:", e.name);
    process.exit(1);
  });

for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, async () => {
    await bot.stop();
    await mongoose.disconnect();
    process.exit(0);
  });
