/** Details of the selling company for invoices. Typed in by an admin, nothing is made up here. */
const Setting = require("../models/Setting");
const { clean } = require("./text");

const FIELDS = {
  name: 200, // ООО «…»
  inn: 20,
  address: 300,
  bank: 200,
  account: 40,
  mfo: 20,
  director: 120,
  phone: 60,
  vat: 5, // "yes" when the company pays VAT, otherwise empty
};

async function getCompany() {
  const saved = ((await Setting.findById("company").lean()) || {}).value || {};
  const company = {};
  for (const key of Object.keys(FIELDS)) company[key] = saved[key] || process.env[`COMPANY_${key.toUpperCase()}`] || "";
  return company;
}

async function saveCompany(body, userId) {
  const value = {};
  for (const [key, max] of Object.entries(FIELDS)) value[key] = clean(body && body[key], max);
  await Setting.updateOne({ _id: "company" }, { $set: { value, updatedBy: userId } }, { upsert: true });
  return getCompany();
}

/** Enough to ask for a bank transfer. */
const isComplete = (c) => !!(c.name && c.inn && c.bank && c.account && c.mfo);

module.exports = { FIELDS, getCompany, saveCompany, isComplete };
