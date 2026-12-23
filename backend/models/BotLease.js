const mongoose = require("mongoose");

/** Telegram lets only one program read the bot's messages. Whoever holds this record does it. */
module.exports = mongoose.model(
  "BotLease",
  new mongoose.Schema({ _id: String, owner: String, username: String, until: Date }, { versionKey: false })
);
