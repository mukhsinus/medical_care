const mongoose = require("mongoose");

/** A client's private chat with the bot. The phone comes from a contact they shared, so it is theirs. */
const telegramChatSchema = new mongoose.Schema(
  {
    chatId: { type: String, required: true, unique: true },
    phone: { type: String },
    locale: { type: String, enum: ["ru", "uz", "en"], default: "ru" },
    loginRequest: String, // the login this chat is confirming right now
    orders: [String], // orders opened from the site: get status messages without sharing the phone
  },
  { timestamps: true, versionKey: false }
);

telegramChatSchema.index({ phone: 1 });

module.exports = mongoose.model("TelegramChat", telegramChatSchema);
