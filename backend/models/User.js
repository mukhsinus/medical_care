const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true }, // +998901234567
    email: { type: String, unique: true, sparse: true },
    // Hash. Empty for people who only placed an order: they log in with a code from Telegram.
    password: { type: String },
    role: { type: String, enum: ["user", "admin"], default: "user" },

    phoneVerified: { type: Boolean, default: false }, // the number was confirmed in Telegram
    // After a login by code a new password may be set without the old one until this moment.
    passwordFreeUntil: { type: Date },

    resetPasswordToken: String,
    resetPasswordExpires: Date,

    addressText: { type: String }, // one line, as it is typed in the order
    address: {
      house: { type: String },
      street: { type: String },
      city: { type: String },
      zip: { type: String },
    },
    company: { type: String },
    inn: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
