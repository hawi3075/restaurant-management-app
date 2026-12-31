// How an order moves:
//   1. A customer orders, or a waiter orders for them.
//   2. A waiter approves it (their own orders are approved already).   -> kitchen
//   3. The chef cooks it and marks it Ready.                           -> waiter is told
//   4. The waiter serves it and records the money they were given.     -> cashier
//   5. The cashier confirms the money, or reports a shortage.          -> manager
// `status` follows the food. `paymentStatus` follows the money:
//   Pending (not paid) -> Paid (waiter has it) -> Approved (cashier has it)
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');
const User = require('../models/User');
const MoneyReport = require('../models/MoneyReport');
const { MANAGERS, STAFF, normalizeRole, requireAuth, requireRole } = require('../middleware/auth');
const { emitToStaff, emitOrder } = require('../utils/realtime');
const { startOfToday, receivedAmount, summarize, sum, round } = require('../utils/money');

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
const WAITING_APPROVAL = ['Pending', 'AwaitingPaymentApproval'];

// What each role may move an order to, and from. Managers may set any status.
const ROLE_STATUSES = {
  kitchen: { Preparing: ['Confirmed', 'Preparing'], Ready: ['Confirmed', 'Preparing'] },
  waiter: { Served: ['Ready'] },
  driver: { 'Out for Delivery': ['Ready'], Served: ['Out for Delivery'] },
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

// --- CUSTOMER ORDERS WAITING FOR A WAITER (GET /api/orders/waiter/approvals) ---
router.get('/waiter/approvals', requireRole('waiter', ...MANAGERS), async (req, res) => {
  const orders = await Order.find({ status: { $in: WAITING_APPROVAL }, paymentStatus: { $ne: 'Rejected' } })
    .populate('customer', CONTACT).populate('table').sort({ createdAt: -1 });
  res.json({ success: true, orders });
});

// --- APPROVED ORDERS THE CASHIER HAS NOT CONFIRMED YET (GET /api/orders/waiter/payments) ---
router.get('/waiter/payments', requireRole('waiter', ...MANAGERS), async (req, res) => {
  const orders = await Order.find({
    status: { $nin: [...WAITING_APPROVAL, 'Cancelled'] },
    paymentStatus: { $in: ['Pending', 'Paid'] },
  }).populate('customer', CONTACT).populate('table').sort({ createdAt: -1 });
  res.json({ success: true, orders });
});

// --- THE WAITER'S OWN MONEY FOR TODAY (GET /api/orders/waiter/audit) ---
router.get('/waiter/audit', requireRole('waiter'), async (req, res) => {
  const orders = await Order.find({
    status: { $ne: 'Cancelled' },
    $or: [
      { paymentCollectedBy: req.user.id, paymentReceivedAt: { $gte: startOfToday() } },
      { waiter: req.user.id, status: 'Served', paymentStatus: 'Pending' },
    ],
  });
  res.json({ success: true, audit: summarize(orders) });
});

// --- MONEY THE CASHIER SAYS IS MISSING (GET /api/orders/waiter/reports) ---
// A waiter only sees reports about their own orders.
router.get('/waiter/reports', requireRole('waiter'), async (req, res) => {
  const reports = await MoneyReport.find({ waiter: req.user.id })
    .populate({ path: 'order', select: 'orderItems.name orderItems.quantity table tableNumber serviceType', populate: { path: 'table' } })
    .sort({ createdAt: -1 }).limit(100);
  const missing = (report) => round(report.expected - report.received);

  res.json({
    success: true,
    missing: sum(reports.filter((report) => report.status === 'Open'), missing),
    unseen: reports.filter((report) => !report.seenByWaiterAt).length,
    reports: reports.map((report) => ({
      _id: report._id,
      orderId: report.order?._id || null,
      items: (report.order?.orderItems || []).map((item) => `${item.quantity}x ${item.name}`).join(', '),
      table: report.order?.table?.tableNumber || report.order?.tableNumber || '',
      serviceType: report.order?.serviceType || 'dine-in',
      expected: report.expected,
      received: report.received,
      missing: missing(report),
      note: report.note,
      cashierName: report.cashierName,
      status: report.status,
      seen: Boolean(report.seenByWaiterAt),
      createdAt: report.createdAt,
    })),
  });
});

// --- THE WAITER OPENED THEIR REPORTS (PUT /api/orders/waiter/reports/seen) ---
router.put('/waiter/reports/seen', requireRole('waiter'), async (req, res) => {
  await MoneyReport.updateMany({ waiter: req.user.id, seenByWaiterAt: null }, { seenByWaiterAt: new Date() });
  res.json({ success: true });
});

// --- MONEY WAITING FOR THE CASHIER (GET /api/orders/cashier/pending) ---
router.get('/cashier/pending', requireRole('cashier', ...MANAGERS), async (req, res) => {
  const orders = await Order.find({ paymentStatus: 'Paid', status: { $nin: [...WAITING_APPROVAL, 'Cancelled'] } })
    .populate('customer', CONTACT).populate('table').populate('paymentCollectedBy', 'name email role').sort({ paymentReceivedAt: -1 });
  res.json({ success: true, orders });
});

// --- CASHIER RECEIPT LEDGER ---
router.get('/cashier/ledger', requireRole('cashier', ...MANAGERS), async (req, res) => {
  const approved = await Order.find({ paymentStatus: 'Approved', status: { $ne: 'Cancelled' } })
    .populate('paymentApprovedBy', 'name email role')
    .populate('paymentCollectedFrom', 'name email role')
    .populate('waiter', 'name email role')
    .sort({ paymentApprovedAt: -1 });
  const today = approved.filter((order) => order.paymentApprovedAt >= startOfToday());

  res.json({
    success: true,
    todayTotal: sum(today, receivedAmount),
    todayCount: today.length,
    receipts: approved.map((order) => ({
      orderId: order._id,
      amount: receivedAmount(order),
      expected: order.totalAmount,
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

  // Only people approved by the admin can order delivery
  if (body.serviceType === 'delivery' && !MANAGERS.includes(req.user.role)
    && !(await User.exists({ _id: req.user.id, deliveryApproved: true }))) {
    return res.status(403).json({
      success: false,
      code: 'DELIVERY_NOT_APPROVED',
      message: "Sorry, you can't access delivery. The admin has not approved your account for delivery yet.",
    });
  }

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
    customerName: text(body.customerName) || (isStaff ? 'Walk-in Customer' : req.user.name),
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
      city: text(address.city) || 'Hawassa',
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

  // A waiter ordering for a customer has already approved it
  const approved = ['waiter', ...MANAGERS].includes(req.user.role);
  if (approved) order.status = 'Confirmed';

  await order.save();
  await order.populate('table');

  emitToStaff(req, 'new_order_placed', order);
  if (approved) emitToStaff(req, 'new_kitchen_order', order);
  return res.status(201).json({ success: true, order });
});

// --- WAITER APPROVES THE ORDER (PUT /api/orders/:id/approve) ---
// This is about the food only. The money is recorded later.
router.put('/:id/approve', requireRole('waiter', ...MANAGERS), async (req, res) => {
  const approved = req.body.approved !== false;
  // Matching on the status means two waiters can't both approve the same order
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, status: { $in: WAITING_APPROVAL } },
    {
      status: approved ? 'Confirmed' : 'Cancelled',
      ...(req.user.role === 'waiter' ? { waiter: req.user.id } : {}),
    },
    { returnDocument: 'after' }
  ).populate('table');
  if (!order) return badRequest(res, 'This order is not waiting for approval.');

  emitOrder(req, 'order_status_updated', order);
  if (approved) emitToStaff(req, 'new_kitchen_order', order);
  return res.json({ success: true, order });
});

// --- WAITER TAKES READY FOOD FROM THE KITCHEN (PUT /api/orders/:id/pick-up) ---
router.put('/:id/pick-up', requireRole('waiter', ...MANAGERS), async (req, res) => {
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, status: 'Ready', serviceType: { $ne: 'delivery' }, pickedUpAt: null },
    { pickedUpAt: new Date(), pickedUpBy: req.user.name },
    { returnDocument: 'after' }
  ).populate('table');
  if (!order) {
    const current = await Order.findById(req.params.id);
    if (!current) return res.status(404).json({ message: 'Order not found.' });
    return badRequest(res, current.pickedUpAt
      ? `${current.pickedUpBy} already picked up this food.`
      : 'This food is not ready to pick up.');
  }

  emitToStaff(req, 'food_picked_up', order);
  return res.json({ success: true, order });
});

// --- WAITER HAS THE CUSTOMER'S MONEY (PUT /api/orders/:id/collect-payment) ---
router.put('/:id/collect-payment', requireRole('waiter', ...MANAGERS), async (req, res) => {
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, paymentStatus: 'Pending', status: { $nin: [...WAITING_APPROVAL, 'Cancelled'] } },
    {
      paymentStatus: 'Paid',
      paymentCollectedBy: req.user.id,
      paymentCollectedFrom: req.user.id,
      paymentReceivedAt: new Date(),
    },
    { returnDocument: 'after' }
  ).populate('table');
  if (!order) return badRequest(res, 'This order is not waiting for payment.');

  emitOrder(req, 'order_payment_updated', order);
  return res.json({ success: true, order });
});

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

// --- CASHIER HAS THE WAITER'S MONEY (PUT /api/orders/:id/payment-approval) ---
// Send `receivedAmount` when it is less than the total. That reports the
// shortage to the manager and the waiter, and only the money received counts as revenue.
router.put('/:id/payment-approval', requireRole('cashier', ...MANAGERS), async (req, res) => {
  const order = await Order.findById(req.params.id).populate('paymentCollectedBy', 'name');
  if (!order) return res.status(404).json({ message: 'Order not found.' });
  if (order.paymentStatus === 'Approved') return badRequest(res, 'This payment has already been confirmed.');
  if (order.paymentStatus !== 'Paid' || [...WAITING_APPROVAL, 'Cancelled'].includes(order.status)) {
    return badRequest(res, 'The waiter has not handed over money for this order.');
  }

  const received = req.body.receivedAmount === undefined ? order.totalAmount : Number(req.body.receivedAmount);
  if (!Number.isFinite(received) || received < 0 || received > order.totalAmount) {
    return badRequest(res, `Enter an amount between 0 and ${order.totalAmount}.`);
  }

  const now = new Date();
  const waiterName = order.paymentCollectedBy?.name || 'Online payment';
  const waiterId = order.paymentCollectedBy?._id || null;
  const saved = await Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: 'Paid' },
    {
      paymentStatus: 'Approved',
      paymentApprovedBy: req.user.id,
      paymentApprovedAt: now,
      cashierReceipt: {
        amount: received,
        cashierId: req.user.id,
        cashierName: req.user.name,
        waiterId,
        waiterName,
        acceptedAt: now,
        paymentMethod: order.paymentMethod,
        orderId: String(order._id),
      },
    },
    { returnDocument: 'after' }
  ).populate('table');
  if (!saved) return badRequest(res, 'This payment has already been confirmed.');

  if (received < order.totalAmount) {
    await MoneyReport.create({
      order: order._id,
      waiter: waiterId,
      waiterName,
      cashier: req.user.id,
      cashierName: req.user.name,
      expected: order.totalAmount,
      received,
      note: text(req.body.note).slice(0, 1000),
    });
  }

  emitOrder(req, 'order_payment_updated', saved);
  return res.json({ success: true, order: saved, reported: received < order.totalAmount });
});

// --- UPDATE ORDER STATUS (PUT /api/orders/:id/status) ---
router.put('/:id/status', requireRole(...STAFF), async (req, res) => {
  const status = STATUS_ALIASES[text(req.body.status)];
  if (!status) return badRequest(res, `Unknown order status "${text(req.body.status)}".`);

  const { role, id: userId } = req.user;
  const isManager = MANAGERS.includes(role);
  const allowedFrom = ROLE_STATUSES[role]?.[status];
  if (!isManager && !allowedFrom) {
    return res.status(403).json({ message: `You do not have permission to mark orders as ${status}.` });
  }

  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found.' });
  if (WAITING_APPROVAL.includes(order.status) && !['Confirmed', 'Cancelled', 'Pending'].includes(status)) {
    return badRequest(res, 'A waiter must approve this order first.');
  }
  if (role === 'driver') {
    if (order.serviceType !== 'delivery') return res.status(403).json({ message: 'This is not a delivery order.' });
    if (order.driver && String(order.driver) !== userId) return res.status(403).json({ message: 'Another driver has this order.' });
    order.driver = userId;
  }
  if (!isManager && !allowedFrom.includes(order.status)) {
    return badRequest(res, `This order can't be marked ${status} yet.`);
  }

  const newlyApproved = WAITING_APPROVAL.includes(order.status) && status === 'Confirmed';
  order.status = status;
  if (['Confirmed', 'Preparing', 'Ready'].includes(status)) {
    // Back in the kitchen, so an earlier pick-up no longer counts
    order.pickedUpAt = null;
    order.pickedUpBy = '';
  }
  await order.save();
  await order.populate('table');

  emitOrder(req, 'order_status_updated', order);
  if (newlyApproved) emitToStaff(req, 'new_kitchen_order', order);
  if (status === 'Ready') {
    emitToStaff(req, 'food_ready', order);
    if (order.serviceType === 'dine-in') emitToStaff(req, 'dine_in_order_ready', order);
  }
  return res.json({ success: true, order });
});

module.exports = router;
