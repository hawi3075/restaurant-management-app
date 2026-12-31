const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const User = require('../models/User');
const Inventory = require('../models/Inventory');
const MenuItem = require('../models/MenuItem');


router.get('/metrics', async (req, res) => {
  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const revenueAgg = await Order.aggregate([

      { $match: { $or: [{ paymentStatus: { $in: ['Paid', 'Approved'] } }, { status: { $in: ['Preparing', 'Ready', 'Delivered', 'Completed'] } }] } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } }
    ]);
    const revenue = (revenueAgg[0] && revenueAgg[0].total) || 0;

    const todayCashierAgg = await Order.aggregate([
      { $match: { paymentStatus: 'Approved', paymentApprovedAt: { $gte: todayStart } } },
      { $group: { _id: null, total: { $sum: '$totalAmount' }, count: { $sum: 1 } } }
    ]);

    const cashierRevenue = todayCashierAgg[0]?.total || 0;
    const cashierReceiptCount = todayCashierAgg[0]?.count || 0;

    const activeOrders = await Order.countDocuments({ status: { $in: ['Pending', 'Confirmed', 'Preparing', 'Ready'] } });

    const totalStaff = await User.countDocuments({ role: { $ne: 'customer' } });
    const inventoryItems = await Inventory.countDocuments();
    const menuCount = await MenuItem.countDocuments();

    return res.json({ revenue, cashierRevenue, cashierReceiptCount, activeOrders, totalStaff, inventoryItems, menuCount });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});


router.get('/orders', async (req, res) => {
  try {
    const orders = await Order.find({})
      .populate('customer', 'name email') // Populates customer details based on your DB schema
      .sort({ createdAt: -1 }); // Sort newest orders first

    return res.json(orders);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;