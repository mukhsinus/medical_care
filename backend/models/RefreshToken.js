const mongoose = require("mongoose");

const refreshSchema = new mongoose.Schema({
  token: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  ip: String,
  userAgent: String,
  // Already exchanged. Two tabs may send the same token at once, so for a minute it still leads to its successor.
  replaced: Boolean,
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
});

refreshSchema.index({ userId: 1 });
refreshSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("RefreshToken", refreshSchema);
