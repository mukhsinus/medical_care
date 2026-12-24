/**
 * The Telegram bot. For clients: login codes and news about their orders.
 * For managers: new orders in a group, lists of orders and clients.
 *
 * It runs inside the server and may also be started alone (node bot.js). Telegram gives
 * messages to one program at a time, so the program that holds the lease in the
 * database reads them and the others wait.
 */
const crypto = require("crypto");
const telegram = require("../lib/telegram");
const BotLease = require("../models/BotLease");
const { onUpdate } = require("./handlers");

const LEASE_MS = 90_000;
const LONG_POLL_S = 25;
const me = crypto.randomUUID();
const log = (...a) => console.log("[BOT]", ...a);

let stopped = true;
let wake = null;
let request = null;

const sleep = (ms) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    wake = () => {
      clearTimeout(timer);
      resolve();
    };
  });

async function takeLease(username) {
  const now = new Date();
  try {
    const lease = await BotLease.findOneAndUpdate(
      { _id: "poller", $or: [{ owner: me }, { until: { $lt: now } }] },
      { $set: { owner: me, username, until: new Date(now.getTime() + LEASE_MS) } },
      { upsert: true, returnDocument: "after" }
    );
    return lease.owner === me;
  } catch (err) {
    if (err.code === 11000) return false; // somebody else holds it
    throw err;
  }
}
/** The site offers Telegram only while the lease is alive, so it is given up at once. */
const dropLease = () => BotLease.updateOne({ _id: "poller", owner: me }, { $set: { until: new Date(0) } }).catch(() => {});

async function loop() {
  let username = null;
  let offset;
  let pause = 0;
  while (!stopped) {
    if (pause) await sleep(pause);
    if (stopped) break;
    try {
      if (!username) {
        const hook = await telegram.call("getWebhookInfo");
        if (hook && hook.url) {
          log("a webhook is set for this bot by another program, not touching it");
          pause = 10 * 60_000;
          continue;
        }
        ({ username } = await telegram.call("getMe"));
      }
      if (!(await takeLease(username))) {
        pause = 20_000;
        continue;
      }
      request = new AbortController();
      const updates = await telegram.call(
        "getUpdates",
        { offset, timeout: LONG_POLL_S, allowed_updates: ["message", "callback_query", "my_chat_member"] },
        { timeout: (LONG_POLL_S + 15) * 1000, signal: request.signal }
      );
      for (const update of updates) {
        offset = update.update_id + 1;
        await onUpdate(update).catch((e) => console.error("[BOT] update failed:", e.message));
      }
      pause = 0;
    } catch (err) {
      if (stopped) break;
      if (err.code === 409) {
        log("another program reads this bot, stepping back for a minute");
        await dropLease();
        pause = 60_000;
      } else if (err.code === 401 || err.code === 404) {
        log("TELEGRAM_BOT_TOKEN is not accepted");
        await dropLease();
        pause = 10 * 60_000;
      } else {
        console.error("[BOT]", err.message);
        pause = Math.min(60_000, Math.max(3_000, pause * 2));
      }
    }
  }
  await dropLease();
}

let running = null;
function start() {
  if (!stopped) return running;
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    log("TELEGRAM_BOT_TOKEN is not set: no login codes and no messages about orders");
    return null;
  }
  stopped = false;
  running = loop().catch((e) => console.error("[BOT] stopped:", e));
  return running;
}

async function stop() {
  if (stopped) return;
  stopped = true;
  if (wake) wake();
  if (request) request.abort();
  await running;
}

module.exports = { start, stop };
