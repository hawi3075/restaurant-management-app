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
    city: { type: String, default: 'Hawassa' },
    latitude: { type: Number },
    longitude: { type: Number }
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
  // Set when a waiter takes ready food from the kitchen
  pickedUpAt: { type: Date, default: null },
  pickedUpBy: { type: String, default: '' },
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

// Older orders hold a full copy of each dish photo, which made one order list an 8 MB
// download. Lists leave the photos in the database and send the short menu link instead.
orderSchema.pre('find', function skipPhotos() {
  if (this.projection() && Object.keys(this.projection()).length) return;
  this.select('-orderItems.image');
  this.addPhotoLinks = true;
});
orderSchema.post('find', async function addPhotoLinks(orders) {
  if (!this.addPhotoLinks || !orders.length) return;
  const rows = await this.model.aggregate([
    { $match: { _id: { $in: orders.map((order) => order._id) } } },
    {
      $project: {
        images: {
          $map: {
            input: '$orderItems',
            as: 'item',
            in: {
              $cond: [
                { $regexMatch: { input: { $ifNull: ['$$item.image', ''] }, regex: '^data:' } },
                { $concat: ['/api/menu/', { $toString: '$$item.menuItem' }, '/image?v=order'] },
                '$$item.image',
              ],
            },
          },
        },
      },
    },
  ]);
  const byOrder = new Map(rows.map((row) => [String(row._id), row.images]));
  for (const order of orders) {
    const images = byOrder.get(String(order._id)) || [];
    order.orderItems.forEach((item, index) => { if (images[index]) item.image = images[index]; });
  }
});

module.exports = mongoose.model('Order', orderSchema);