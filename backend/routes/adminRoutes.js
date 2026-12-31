const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const User = require('../models/User');
const Inventory = require('../models/Inventory');
const MenuItem = require('../models/MenuItem');
const { MANAGERS, requireRole } = require('../middleware/auth');

router.use(requireRole(...MANAGERS));

const sumOrders = async (match) => {
  const [result] = await Order.aggregate([
    { $match: { status: { $ne: 'Cancelled' }, ...match } },
    { $group: { _id: null, total: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
  ]);
  return { total: result?.total || 0, count: result?.count || 0 };
};

router.get('/metrics', async (req, res) => {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [allTime, today, activeOrders, totalStaff, inventoryItems, menuCount] = await Promise.all([
    sumOrders({ paymentStatus: { $in: ['Paid', 'Approved'] } }),
    sumOrders({ paymentStatus: 'Approved', paymentApprovedAt: { $gte: todayStart } }),
    Order.countDocuments({ status: { $nin: ['Served', 'Cancelled'] } }),
    User.countDocuments({ role: { $ne: 'customer' } }),
    Inventory.countDocuments(),
    MenuItem.countDocuments(),
  ]);

  res.json({
    revenue: allTime.total, // all time
    cashierRevenue: today.total, // today
    cashierReceiptCount: today.count,
    activeOrders,
    totalStaff,
    inventoryItems,
    menuCount,
  });
});

router.get('/orders', async (req, res) => {
  res.json(await Order.find().populate('customer', 'name email').populate('table').sort({ createdAt: -1 }));
});

module.exports = router;
