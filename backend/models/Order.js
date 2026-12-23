const mongoose = require("mongoose");

/** One attempt to pay that did not end in a payment. The order itself keeps the current one. */
const pastTransactionSchema = new mongoose.Schema(
  {
    provider: String,
    id: String,
    amount: Number, // UZS
    createdAt: Date,
    cancelledAt: Date,
    reason: Number,
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    // 1001, 1002… what people say on the phone. Orders made before the new site have none.
    number: { type: Number },
    // Opens the order without logging in: /ru/order/<id>/<accessKey>
    accessKey: { type: String },
    // Made by the browser once per order: a second press on the button returns the same order.
    requestId: { type: String },
    locale: { type: String, enum: ["ru", "uz", "en"], default: "ru" },

    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    isGuest: { type: Boolean, default: false },

    items: [
      {
        productId: { type: String, required: true },
        name: { type: String, required: true }, // in Russian, with size and colour: for managers and the receipt
        description: { type: String },
        size: { type: String }, // short key from the catalog: "20g"
        color: { type: String }, // short key from the catalog: "white"
        unit: { type: String },
        quantity: { type: Number, required: true },
        price: { type: Number, required: true }, // UZS at the time of the order
        toOrder: { type: Boolean }, // was not in stock in this quantity: the date is confirmed by a manager
        deducted: { type: Number, default: 0 }, // taken from stock for this line
        ikpuCode: { type: String },
        package_code: { type: String },
        vat_percent: { type: Number, default: 12 },
      },
    ],

    amount: { type: Number, required: true }, // UZS
    currency: { type: String, default: "UZS" },

    // What happens with the goods. Orders made before the new site have no status: see lib/orders.js.
    status: { type: String, enum: ["new", "confirmed", "shipped", "delivered", "cancelled"] },
    history: [
      {
        _id: false,
        status: String,
        at: { type: Date, default: Date.now },
        by: String, // "client", "manager", "payment"
        note: String,
      },
    ],
    managerNote: { type: String },

    // How it is paid
    paymentProvider: { type: String, enum: ["invoice", "payme", "click", "uzum"], default: "invoice" },
    paymentStatus: {
      type: String,
      enum: ["pending", "processing", "completed", "cancelled", "failed", "refunded"],
      default: "pending",
    },
    paidAt: { type: Date },
    providerTransactionId: { type: String },
    providerRawResponse: { type: Object },
    callbackVerified: { type: Boolean, default: false },
    pastTransactions: [pastTransactionSchema],
    fiscal: { type: Object }, // receipt data sent by Payme
    stockDeducted: { type: Boolean, default: false },

    meta: {
      ip: String,
      userAgent: String,
      notes: String,
      paycomTime: Number, // time of the transaction on the Payme side
      paycomCreatedAt: Date,
      paycomPerformedAt: Date,
      paycomCancelledAt: Date,
      cancellationReason: { type: String, default: null },

      uzumTransId: String,
      uzumCreatedAt: Date,
      uzumConfirmedAt: Date,
      uzumReversedAt: Date,
      uzumRefundedAt: Date,
      uzumPaymentSource: String,
      uzumPhone: String,
      uzumCardType: String,
    },

    customer: {
      fullName: String,
      phone: String,
      address: String,
      company: String,
      inn: String,
      comment: String,
    },

    date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

orderSchema.index({ paymentProvider: 1, "meta.paycomCreatedAt": 1 });
orderSchema.index({ number: 1 }, { unique: true, sparse: true });
orderSchema.index({ requestId: 1 }, { unique: true, sparse: true });
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ "customer.phone": 1 });
orderSchema.index({ providerTransactionId: 1 });

module.exports = mongoose.model("Order", orderSchema);
