const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');
const User = require('../models/User');
const { MANAGERS, STAFF, normalizeRole, requireAuth, requireRole } = require('../middleware/auth');
const { emitToStaff, emitOrder } = require('../utils/realtime');

const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1541544741938-0af808871cc0?auto=format&fit=crop&w=400&q=80';
const CONTACT = 'name email phone address';

const STATUS_ALIASES = {
  Pending: 'Pending',
  Confirmed: 'Confirmed',
  Preparing: 'Preparing',
  Cooking: 'Preparing',
  Ready: 'Ready',
  'Ready for Pickup': 'Ready',
  'Out for Delivery': 'Out for Delivery',
  'On the Way': 'Out for Delivery',
  Served: 'Served',
  Delivered: 'Served',
  Completed: 'Served',
  Cancelled: 'Cancelled',
};
const NEEDS_PAYMENT = ['Confirmed', 'Preparing', 'Ready', 'Out for Delivery', 'Served'];

// What each role may move an order to. Managers may set any status.
const ROLE_STATUSES = {
  kitchen: ['Preparing', 'Ready'],
  waiter: ['Served', 'Cancelled'],
  cashier: ['Cancelled'],
  driver: ['Out for Delivery', 'Served'],
};

const text = (value) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');
const badRequest = (res, message) => res.status(400).json({ success: false, message });

// --- STAFF ORDER LIST (GET /api/orders) ---
// Drivers get the deliveries that are ready, plus the ones they are carrying.
router.get('/', requireRole(...STAFF), async (req, res) => {
  const query = req.user.role === 'driver'
    ? { serviceType: 'delivery', $or: [{ status: 'Ready' }, { status: 'Out for Delivery', driver: { $in: [null, req.user.id] } }] }
    : {};
  const orders = await Order.find(query).populate('customer', CONTACT).populate('table').sort({ createdAt: -1 });
  res.json({ success: true, orders });
});

// --- SIGNED-IN USER'S OWN ORDERS (GET /api/orders/user) ---
router.get('/user', requireAuth, async (req, res) => {
  const orders = await Order.find({ customer: req.user.id }).sort({ createdAt: -1 });

  res.json({
    success: true,
    orders: orders.map((order) => ({
      _id: order._id,
      id: `ORD-${order._id.toString().slice(-4).toUpperCase()}`,
      createdAt: order.createdAt,
      date: order.createdAt.toLocaleString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
      }),
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      serviceType: order.serviceType,
      deliveryAddress: order.serviceType === 'delivery' ? order.deliveryAddress : null,
      orderItems: order.orderItems,
      items: order.orderItems.map((item) => `${item.quantity}x ${item.name}`).join(', '),
      totalAmount: order.totalAmount,
      total: `ETB ${order.totalAmount.toFixed(2)}`,
      image: order.orderItems[0]?.image || FALLBACK_IMAGE,
    })),
  });
});

// --- KITCHEN QUEUE (GET /api/orders/incoming) ---
router.get('/incoming', requireRole('kitchen', ...MANAGERS), async (req, res) => {
  const orders = await Order.find({
    paymentStatus: 'Approved',
    status: { $in: ['Confirmed', 'Preparing', 'Ready'] },
  }).populate('table').sort({ createdAt: -1 });
  res.json({ success: true, orders });
});

// --- ACTIVE DELIVERIES (GET /api/orders/driver/active) ---
router.get('/driver/active', requireRole('driver', ...MANAGERS), async (req, res) => {
  const orders = await Order.find({ serviceType: 'delivery', status: { $in: ['Ready', 'Out for Delivery'] } })
    .populate('customer', CONTACT).sort({ createdAt: -1 });
  res.json(orders);
});

// --- ACTIVE DINE-IN ORDERS (GET /api/orders/waiter/active) ---
router.get('/waiter/active', requireRole('waiter', ...MANAGERS), async (req, res) => {
  const orders = await Order.find({ serviceType: { $ne: 'delivery' }, status: { $nin: ['Served', 'Cancelled'] } })
    .populate('table').populate('customer', CONTACT).sort({ createdAt: -1 });
  res.json(orders);
});

// --- ORDERS WAITING FOR PAYMENT APPROVAL ---
router.get('/cashier/pending', requireRole('waiter', 'cashier', ...MANAGERS), async (req, res) => {
  const orders = await Order.find({ paymentStatus: { $in: ['Pending', 'Paid'] }, status: { $ne: 'Cancelled' } })
    .populate('customer', CONTACT).populate('table').populate('paymentCollectedBy', 'name email role').sort({ createdAt: -1 });
  res.json({ success: true, orders });
});

// --- CASHIER RECEIPT LEDGER ---
router.get('/cashier/ledger', requireRole('cashier', ...MANAGERS), async (req, res) => {
  const approved = await Order.find({ paymentStatus: 'Approved', status: { $ne: 'Cancelled' } })
    .populate('paymentApprovedBy', 'name email role')
    .populate('paymentCollectedFrom', 'name email role')
    .populate('waiter', 'name email role')
    .sort({ paymentApprovedAt: -1 });

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const today = approved.filter((order) => order.paymentApprovedAt >= todayStart);

  res.json({
    success: true,
    todayTotal: today.reduce((sum, order) => sum + order.totalAmount, 0),
    todayCount: today.length,
    receipts: approved.map((order) => ({
      orderId: order._id,
      amount: Number(order.cashierReceipt?.amount || order.totalAmount || 0),
      cashierId: order.paymentApprovedBy?._id || order.cashierReceipt?.cashierId || null,
      cashierName: order.paymentApprovedBy?.name || order.cashierReceipt?.cashierName || 'Cashier',
      waiterId: order.paymentCollectedFrom?._id || order.waiter?._id || order.cashierReceipt?.waiterId || null,
      waiterName: order.paymentCollectedFrom?.name || order.waiter?.name || order.cashierReceipt?.waiterName || 'Waiter',
      acceptedAt: order.paymentApprovedAt || order.cashierReceipt?.acceptedAt || order.updatedAt,
      paymentMethod: order.paymentMethod,
      status: order.status,
    })),
  });
});

// Turns cart lines into order lines using the menu's own names and prices.
// Whatever price the app sent is ignored. Returns { error } or { items }.
const resolveItems = async (lines) => {
  if (!Array.isArray(lines) || lines.length === 0) return { error: 'Your order is empty.' };
  if (lines.length > 100) return { error: 'This order has too many items.' };

  const ids = lines.map((line) => text(line?.menuItem));
  if (!ids.every((id) => mongoose.isValidObjectId(id))) {
    return { error: 'Some items in your cart are out of date. Please remove them and add them again.' };
  }
  const dishes = await MenuItem.listLight({ _id: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) } });
  const byId = new Map(dishes.map((dish) => [String(dish._id), dish]));

  const items = [];
  for (const [index, line] of lines.entries()) {
    const dish = byId.get(ids[index]);
    const quantity = Number(line.quantity);
    if (!dish || dish.availabilityStatus === false) {
      return { error: `${dish?.name || text(line.name) || 'An item in your cart'} is no longer available.` };
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      return { error: `Please choose a quantity between 1 and 100 for ${dish.name}.` };
    }
    items.push({ menuItem: dish._id, name: dish.name.trim(), image: dish.image, quantity, unitPrice: dish.price });
  }
  return { items };
};

// --- CREATE ORDER (POST /api/orders) ---
router.post('/', requireAuth, async (req, res) => {
  const body = req.body;
  const isStaff = STAFF.includes(req.user.role);

  const { items, error } = await resolveItems(body.orderItems);
  if (error) return badRequest(res, error);

  const totalAmount = Math.round(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0) * 100) / 100;
  // Never charge an amount different from the one shown on screen.
  if (body.totalAmount !== undefined && Math.abs(Number(body.totalAmount) - totalAmount) > 0.01) {
    return res.status(409).json({
      success: false,
      code: 'PRICE_CHANGED',
      message: `Some prices have changed. The new total is ETB ${totalAmount.toFixed(2)}. Please check it and order again.`,
      totalAmount,
      items: items.map(({ menuItem, unitPrice }) => ({ menuItem, unitPrice })),
    });
  }

  const serviceType = body.serviceType === 'delivery' ? 'delivery' : 'dine-in';
  const order = new Order({
    customer: isStaff ? null : req.user.id,
    customerName: text(body.customerName) || (isStaff ? 'Walk-in' : req.user.name),
    phone: text(body.phone),
    serviceType,
    waiter: req.user.role === 'waiter' ? req.user.id : null,
    orderItems: items,
    totalAmount,
    specialInstructions: text(body.specialInstructions),
    paymentMethod: body.paymentMethod || 'cash',
    paymentReference: text(body.paymentReference),
    status: 'AwaitingPaymentApproval',
  });

  if (serviceType === 'delivery') {
    const address = body.deliveryAddress || {};
    if (!text(address.street)) return badRequest(res, 'A delivery address is required.');
    order.deliveryAddress = {
      street: text(address.street),
      city: text(address.city) || undefined,
      latitude: Number(address.latitude) || undefined,
      longitude: Number(address.longitude) || undefined,
    };
  } else {
    order.tableNumber = text(body.tableNumber) || text(body.table);
    const table = mongoose.isValidObjectId(order.tableNumber)
      ? await Table.findById(order.tableNumber)
      : await Table.findOne({ tableNumber: Number(order.tableNumber) || -1 });
    if (table) {
      order.table = table._id;
      order.tableNumber = String(table.tableNumber);
    }
  }

  // Staff who take payments may send an order straight to the kitchen.
  const paidAtTable = body.paymentStatus === 'Approved' && ['waiter', 'cashier', ...MANAGERS].includes(req.user.role);
  if (paidAtTable) approvePayment(order, req.user);

  await order.save();
  await order.populate('table');

  emitToStaff(req, 'new_order_placed', order);
  if (paidAtTable) emitToStaff(req, 'new_kitchen_order', order);
  return res.status(201).json({ success: true, order });
});

function approvePayment(order, staff, collectedFrom) {
  const now = new Date();
  const waiterId = collectedFrom?.id || (staff.role === 'waiter' ? staff.id : order.waiter) || null;
  const waiterName = collectedFrom?.name || (staff.role === 'waiter' ? staff.name : 'Waiter');
  order.paymentStatus = 'Approved';
  order.status = 'Confirmed';
  order.paymentCollectedBy = staff.id;
  order.paymentCollectedFrom = waiterId;
  order.paymentApprovedBy = staff.id;
  order.paymentApprovedAt = now;
  order.paymentReceivedAt = now;
  order.cashierReceipt = {
    amount: order.totalAmount,
    cashierId: staff.id,
    cashierName: staff.name,
    waiterId,
    waiterName,
    acceptedAt: now,
    paymentMethod: order.paymentMethod,
    orderId: String(order._id),
  };
}

// --- ASSIGN DRIVER TO ORDER (PUT /api/orders/:id/assign-driver) ---
router.put('/:id/assign-driver', requireRole(...MANAGERS), async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found.' });
  if (order.serviceType !== 'delivery' || order.status !== 'Ready') {
    return badRequest(res, 'Only a delivery order that is ready can be given to a driver.');
  }
  const driver = mongoose.isValidObjectId(req.body.driverId) ? await User.findById(req.body.driverId) : null;
  if (!driver || normalizeRole(driver.role) !== 'driver') return badRequest(res, 'Please choose a valid driver.');

  order.driver = driver._id;
  order.status = 'Out for Delivery';
  await order.save();
  emitOrder(req, 'order_status_updated', order);
  return res.json({ success: true, order });
});

// --- PAYMENT APPROVAL (PUT /api/orders/:id/payment-approval) ---
router.put('/:id/payment-approval', requireRole('waiter', 'cashier', ...MANAGERS), async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found.' });
  if (order.status === 'Cancelled') return badRequest(res, 'This order was cancelled.');
  if (order.paymentStatus === 'Approved') return badRequest(res, 'This payment has already been approved.');

  if (text(req.body.paymentReference)) order.paymentReference = text(req.body.paymentReference);

  if (req.body.approved === true) {
    const waiter = mongoose.isValidObjectId(req.body.waiterId) ? await User.findById(req.body.waiterId) : null;
    approvePayment(order, req.user, waiter && { id: waiter._id, name: waiter.name });
  } else {
    order.paymentStatus = 'Rejected';
    order.status = 'Pending';
  }
  await order.save();
  await order.populate('table');

  emitOrder(req, 'order_payment_updated', order);
  if (order.paymentStatus === 'Approved') emitToStaff(req, 'new_kitchen_order', order);
  return res.json({ success: true, order });
});

// --- UPDATE ORDER STATUS (PUT /api/orders/:id/status) ---
router.put('/:id/status', requireRole(...STAFF), async (req, res) => {
  const status = STATUS_ALIASES[text(req.body.status)];
  if (!status) return badRequest(res, `Unknown order status "${text(req.body.status)}".`);

  const { role, id: userId } = req.user;
  if (!MANAGERS.includes(role) && !ROLE_STATUSES[role]?.includes(status)) {
    return res.status(403).json({ message: `You do not have permission to mark orders as ${status}.` });
  }

  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found.' });
  if (order.paymentStatus !== 'Approved' && NEEDS_PAYMENT.includes(status)) {
    return badRequest(res, 'Payment must be approved before this order can proceed.');
  }
  if (!MANAGERS.includes(role) && ['Served', 'Cancelled'].includes(order.status)) {
    return badRequest(res, `This order is already ${order.status.toLowerCase()}.`);
  }
  if (role === 'driver') {
    if (order.serviceType !== 'delivery') return res.status(403).json({ message: 'This is not a delivery order.' });
    if (order.driver && String(order.driver) !== userId) return res.status(403).json({ message: 'Another driver has this order.' });
    const from = status === 'Served' ? 'Out for Delivery' : 'Ready';
    if (order.status !== from) return badRequest(res, `This order must be ${from} first.`);
    order.driver = userId;
  }

  order.status = status;
  await order.save();
  await order.populate('table');

  emitOrder(req, 'order_status_updated', order);
  if (status === 'Ready') {
    emitToStaff(req, 'food_ready', order);
    if (order.serviceType === 'dine-in') emitToStaff(req, 'dine_in_order_ready', order);
  }
  return res.json({ success: true, order });
});

module.exports = router;
