// backend/models/User.js
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, default: 'customer' },
  phone: { type: String, default: '' },
  address: { type: String, default: '' },
  shift: { type: String, default: '' },
  profileImage: { type: String, default: '' },
  active: { type: Boolean, default: true },
  deliveryApproved: { type: Boolean, default: false }, // Admin approval for delivery orders
  pushTokens: { type: [String], default: undefined, select: false }, // Phones that get waiter alerts
  // Never returned by a query unless asked for: these allow a password reset.
  resetPasswordToken: { type: String, select: false },
  resetPasswordExpires: { type: Date, select: false }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
