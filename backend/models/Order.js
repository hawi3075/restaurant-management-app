const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  serviceType: { 
    type: String, 
    enum: ['delivery', 'dine-in'], 
    required: true, 
    default: 'dine-in' 
  },
  table: { type: mongoose.Schema.Types.ObjectId, ref: 'Table' }, // Used for dine-in
  tableNumber: { type: String, default: '' }, // As typed by the customer
  customerName: { type: String, default: '' },
  phone: { type: String, default: '' },
  waiter: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Used for dine-in
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // Used for deliveries
  deliveryAddress: {
    street: { type: String },
    city: { type: String, default: 'Adama' },
    latitude: { type: Number, default: 8.5410 },   // Default Adama coordinates
    longitude: { type: Number, default: 39.2705 }
  },
  orderItems: [
    {
      menuItem: { type: mongoose.Schema.Types.ObjectId, ref: 'MenuItem', required: false },
      name: { type: String, required: true },
      image: { type: String },
      quantity: { type: Number, required: true },
      unitPrice: { type: Number, required: true }
    }
  ],
  totalAmount: { type: Number, required: true },
  specialInstructions: { type: String },
  paymentMethod: {
    type: String,
    enum: ['telebirr', 'chapa', 'card', 'cash', 'bank_transfer'],
    lowercase: true,
    trim: true,
    default: 'cash'
  },
  paymentReference: { type: String },
  paymentCollectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  paymentCollectedFrom: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  paymentApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  paymentApprovedAt: { type: Date, default: null },
  paymentReceivedAt: { type: Date, default: null },
  cashierReceipt: {
    amount: { type: Number, default: 0 },
    cashierId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cashierName: { type: String, default: '' },
    waiterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    waiterName: { type: String, default: '' },
    acceptedAt: { type: Date, default: null },
    paymentMethod: { type: String, default: '' },
    orderId: { type: String, default: '' }
  },
  status: { 
    type: String, 
    enum: ['Pending', 'AwaitingPaymentApproval', 'Confirmed', 'Preparing', 'Ready', 'Out for Delivery', 'Served', 'Cancelled'], 
    default: 'Pending' 
  },
  paymentStatus: { 
    type: String, 
    enum: ['Pending', 'Paid', 'Approved', 'Rejected', 'Refunded'], 
    default: 'Pending' 
  }
}, { timestamps: true });

module.exports = mongoose.model('Order', orderSchema);