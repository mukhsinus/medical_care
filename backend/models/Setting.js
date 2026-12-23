const mongoose = require("mongoose");

/** Things an admin changes without a developer: now only the company details for invoices. */
module.exports = mongoose.model(
  "Setting",
  new mongoose.Schema(
    { _id: String, value: { type: mongoose.Schema.Types.Mixed }, updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" } },
    { timestamps: true, versionKey: false }
  )
);
