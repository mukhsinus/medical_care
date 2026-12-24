const mongoose = require("mongoose");

const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false });

/** Next number of a series: atomic, so two orders never share one. */
counterSchema.statics.next = async function (name) {
  for (let i = 0; ; i++) {
    try {
      const doc = await this.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
      return doc.seq;
    } catch (err) {
      if (err.code !== 11000 || i > 3) throw err; // two first orders at once
    }
  }
};

module.exports = mongoose.model("Counter", counterSchema);
