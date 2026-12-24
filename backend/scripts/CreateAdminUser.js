/**
 * Make an administrator of the site. Run by hand on a machine that has backend/.env.
 *
 *   node scripts/CreateAdminUser.js "Имя" 901234567 пароль [почта]   a new account
 *   node scripts/CreateAdminUser.js --promote 901234567              an account that already exists
 */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env"), quiet: true });
const mongoose = require("mongoose");
const login = require("../lib/login");
const { normalizePhone, formatPhone } = require("../lib/phone");

async function main() {
  const args = process.argv.slice(2);
  const promote = args[0] === "--promote";
  const [name, phoneArg, password, email] = promote ? [null, args[1]] : args;
  const phone = normalizePhone(phoneArg);
  if (!phone || (!promote && (!name || !password)))
    throw new Error('Нужны имя, телефон и пароль: node scripts/CreateAdminUser.js "Имя" 901234567 пароль [почта]');
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI не задан в backend/.env");
  if (!promote) login.checkPassword(password);
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });

  let user = await login.findByPhone(phone);
  if (promote && !user) throw new Error("Кабинета с этим номером нет");
  if (!promote && user) throw new Error("Кабинет с этим номером уже есть. Чтобы сделать его администратором, добавьте --promote");
  if (!user) user = await login.createUser({ name, phone, password, email: login.normalizeEmail(email) });
  user.role = "admin";
  await user.save();
  console.log(`Готово: ${user.name}, ${formatPhone(phone)} теперь администратор`);
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
