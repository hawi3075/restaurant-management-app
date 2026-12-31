const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const User = require('../models/User');
const Inventory = require('../models/Inventory');
const MenuItem = require('../models/MenuItem');
const MoneyReport = require('../models/MoneyReport');
const { MANAGERS, requireRole } = require('../middleware/auth');
const { startOfToday, receivedAmount, summarize, sum } = require('../utils/money');

router.use(requireRole(...MANAGERS));

// Revenue is money the cashier has confirmed, not what a waiter says they took
const confirmedOrders = (extra = {}) => Order.find({ paymentStatus: 'Approved', status: { $ne: 'Cancelled' }, ...extra });

router.get('/metrics', async (req, res) => {
  const [allTime, today, activeOrders, totalStaff, inventoryItems, menuCount] = await Promise.all([
    confirmedOrders().select('totalAmount cashierReceipt'),
    confirmedOrders({ paymentApprovedAt: { $gte: startOfToday() } }).select('totalAmount cashierReceipt'),
    Order.countDocuments({ status: { $nin: ['Served', 'Cancelled'] } }),
    User.countDocuments({ role: { $ne: 'customer' } }),
    Inventory.countDocuments(),
    MenuItem.countDocuments(),
  ]);

  res.json({
    revenue: sum(allTime, receivedAmount), // all time
    cashierRevenue: sum(today, receivedAmount), // today
    cashierReceiptCount: today.length,
    activeOrders,
    totalStaff,
    inventoryItems,
    menuCount,
  });
});

router.get('/orders', async (req, res) => {
  res.json(await Order.find().populate('customer', 'name email').populate('table').sort({ createdAt: -1 }));
});

// Everything on the Revenue page
router.get('/revenue', async (req, res) => {
  const today = startOfToday();
  const [confirmed, open, reports] = await Promise.all([
    confirmedOrders().select('-orderItems.image').populate('paymentCollectedBy', 'name').sort({ paymentApprovedAt: -1 }),
    // Money a waiter is holding, and food that was served but never paid for
    Order.find({
      $or: [{ paymentStatus: 'Paid', status: { $ne: 'Cancelled' } }, { paymentStatus: 'Pending', status: 'Served' }],
    }).select('-orderItems.image').populate('paymentCollectedBy waiter', 'name'),
    MoneyReport.find().sort({ status: 1, createdAt: -1 }).limit(100),
  ]);
  const confirmedToday = confirmed.filter((order) => order.paymentApprovedAt >= today);

  const byWaiter = new Map();
  for (const order of [...confirmedToday, ...open]) {
    const waiter = order.paymentCollectedBy || order.waiter;
    const name = waiter?.name || order.cashierReceipt?.waiterName || 'No waiter recorded';
    const key = String(waiter?._id || name);
    if (!byWaiter.has(key)) byWaiter.set(key, { id: key, name, orders: [] });
    byWaiter.get(key).orders.push(order);
  }
  const all = summarize([...confirmed, ...open]);

  res.json({
    total: all.confirmed,
    today: sum(confirmedToday, receivedAmount),
    todayCount: confirmedToday.length,
    waiting: all.waiting,
    missing: all.missing,
    unpaid: all.unpaid,
    waiters: [...byWaiter.values()].map(({ id, name, orders }) => ({ id, name, ...summarize(orders) })),
    reports,
    receipts: confirmed.slice(0, 100).map((order) => ({
      orderId: order._id,
      items: order.orderItems.map((item) => `${item.quantity}x ${item.name}`).join(', '),
      waiterName: order.paymentCollectedBy?.name || order.cashierReceipt?.waiterName || 'Waiter',
      cashierName: order.cashierReceipt?.cashierName || 'Cashier',
      expected: order.totalAmount,
      amount: receivedAmount(order),
      acceptedAt: order.paymentApprovedAt,
    })),
  });
});

router.get('/reports/open-count', async (req, res) => {
  res.json({ count: await MoneyReport.countDocuments({ status: 'Open' }) });
});

router.put('/reports/:id', async (req, res) => {
  const report = await MoneyReport.findById(req.params.id);
  if (!report) return res.status(404).json({ message: 'Report not found.' });
  report.status = req.body.status;
  await report.save();
  return res.json({ success: true, report });
});

module.exports = router;
