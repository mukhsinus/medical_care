const mongoose = require("mongoose");

/** A login by code: the site makes it, the bot sends the code, the site checks it. */
const loginRequestSchema = new mongoose.Schema(
  {
    _id: String, // random, travels in the link t.me/bot?start=l_<id>
    phone: { type: String, required: true },
    locale: { type: String, default: "ru" },
    codeHash: String,
    sentAt: Date,
    tries: { type: Number, default: 0 },
    usedAt: Date,
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

loginRequestSchema.index({ phone: 1, createdAt: -1 });
loginRequestSchema.index({ createdAt: 1 }, { expireAfterSeconds: 2 * 24 * 3600 });

module.exports = mongoose.model("LoginRequest", loginRequestSchema);
