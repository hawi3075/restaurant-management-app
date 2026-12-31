// backend/models/User.js
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, default: 'customer' },
  phone: { type: String, default: '' },
  shift: { type: String, default: '' },
  profileImage: { type: String, default: '' },
  active: { type: Boolean, default: true },
  deliveryApproved: { type: Boolean, default: false }, // Admin approval for delivery orders
  resetPasswordToken: { type: String },
  resetPasswordExpires: { type: Date }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);