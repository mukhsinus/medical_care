const mongoose = require("mongoose");

/** A person who may use the manager commands of the Telegram bot. */
const botAdminSchema = new mongoose.Schema(
  {
    telegramId: { type: String, index: true },
    username: { type: String, required: true, unique: true, trim: true, lowercase: true, minlength: 3, maxlength: 32 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("BotAdmin", botAdminSchema);
