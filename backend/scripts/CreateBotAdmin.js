/**
 * Let a person use the manager commands of the bot (/orders, /clients, /status, /setgroup).
 *
 *   node scripts/CreateBotAdmin.js <Telegram id> <name in latin letters>
 *
 * A person learns their Telegram id from @userinfobot.
 */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env"), quiet: true });
const mongoose = require("mongoose");
const BotAdmin = require("../models/BotAdmin");

async function main() {
  const [telegramId, username] = process.argv.slice(2);
  if (!/^\d{4,15}$/.test(telegramId || "") || !username) throw new Error("Нужны id и имя: node scripts/CreateBotAdmin.js 123456789 aziz");
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI не задан в backend/.env");
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  await BotAdmin.updateOne({ username: username.toLowerCase() }, { $set: { telegramId, isActive: true } }, { upsert: true, runValidators: true });
  console.log(`Готово: ${username} может пользоваться командами бота`);
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
