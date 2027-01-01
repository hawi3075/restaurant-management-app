const mongoose = require('mongoose');

// A customer scanned the QR code on a table and is waiting for a waiter
const waiterCallSchema = new mongoose.Schema({
  table: { type: mongoose.Schema.Types.ObjectId, ref: 'Table', required: true },
  tableNumber: { type: Number, required: true },
  status: { type: String, enum: ['Waiting', 'Accepted', 'Cancelled', 'Missed'], default: 'Waiting' },
  open: { type: Boolean, default: true }, // True while nobody has answered
  answeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  answeredByName: { type: String, default: '' },
  closedAt: { type: Date, default: null },
}, { timestamps: true });

// A table can only have one open call, even when two phones scan together
waiterCallSchema.index({ table: 1 }, { unique: true, partialFilterExpression: { open: true } });

module.exports = mongoose.model('WaiterCall', waiterCallSchema);
