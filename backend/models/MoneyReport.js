const mongoose = require('mongoose');

// Sent by a cashier when a waiter hands over less money than the order total
const moneyReportSchema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  waiter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  waiterName: { type: String, default: 'Waiter' },
  cashier: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  cashierName: { type: String, required: true },
  expected: { type: Number, required: true },
  received: { type: Number, required: true, min: 0 },
  note: { type: String, default: '', maxlength: 1000 },
  seenByWaiterAt: { type: Date, default: null },
  status: { type: String, enum: ['Open', 'Resolved'], default: 'Open' }
}, { timestamps: true });

module.exports = mongoose.model('MoneyReport', moneyReportSchema);
