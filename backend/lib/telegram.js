/** Everything that is sent to Telegram goes through here. */
const axios = require("axios");
const BotChannel = require("../models/BotChannel");

const base = () => (process.env.TELEGRAM_API_URL || "https://api.telegram.org").replace(/\/+$/, "");

async function call(method, params = {}, { timeout = 15_000, signal } = {}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw Object.assign(new Error("TELEGRAM_BOT_TOKEN is not set"), { code: "NO_TOKEN" });
  let data;
  try {
    ({ data } = await axios.post(`${base()}/bot${token}/${method}`, params, { timeout, signal, validateStatus: () => true }));
  } catch (e) {
    // the address holds the bot's token: only the reason may reach a log
    throw Object.assign(new Error(`Telegram ${method}: ${e.code || "network error"}`), { code: e.code || "NETWORK" });
  }
  if (data && data.ok) return data.result;
  throw Object.assign(new Error(`Telegram ${method}: ${data?.description || "bad answer"}`), {
    code: data?.error_code,
    parameters: data?.parameters || {},
  });
}

const send = (chatId, text, extra = {}) =>
  call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...extra });

/** Message to every chat that a manager subscribed with /setgroup. Never throws. */
async function notifyManagers(text, extra) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return 0;
  let sent = 0;
  try {
    const chats = await BotChannel.find().lean();
    if (!chats.length) console.warn("[TELEGRAM] nobody receives orders: add the bot to a group and send /setgroup there");
    for (const { chatId } of chats) {
      try {
        await send(chatId, text, extra);
        sent++;
      } catch (e) {
        const moved = e.parameters?.migrate_to_chat_id;
        if (moved) {
          await BotChannel.updateOne({ chatId }, { $set: { chatId: String(moved), type: "supergroup" } });
          await send(moved, text, extra).then(() => sent++).catch(() => {});
        } else console.error("[TELEGRAM] chat", chatId, e.message);
      }
    }
  } catch (e) {
    console.error("[TELEGRAM]", e.message);
  }
  return sent;
}

module.exports = { call, send, notifyManagers };
