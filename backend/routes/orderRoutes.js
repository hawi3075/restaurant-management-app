const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');

// --- GET USER ORDERS (GET /api/orders/user) ---
router.get('/user', async (req, res) => {
  try {
    // Extract user identifier from auth middleware (req.user) or custom headers
    let query = {};
    if (req.user && req.user.id) {
      query = { customer: req.user.id };
    } else if (req.headers['x-user-email']) {
      query = { 'customer.email': req.headers['x-user-email'] };
    } else if (req.query.email) {
      query = { 'customer.email': req.query.email };
    }

    // CRITICAL FIX: If no user identifier found, return empty array instead of all orders
    if (!query.customer && !query['customer.email']) {
      return res.status(200).json({ success: true, orders: [] });
    }

    const orders = await Order.find(query).sort({ createdAt: -1 });

    const formattedOrders = orders.map(order => ({
      _id: order._id,
      id: order.orderId || `ORD-${order._id.toString().slice(-4).toUpperCase()}`,
      date: new Date(order.createdAt || Date.now()).toLocaleString('en-US', { 
        month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' 
      }),
      status: order.status || 'Preparing',
      paymentStatus: order.paymentStatus || 'Pending',
      paymentMethod: order.paymentMethod || 'telebirr',
      serviceType: order.serviceType || 'dine-in',
      deliveryAddress: order.deliveryAddress || null,
      orderItems: order.orderItems || [],
      items: order.orderItems && order.orderItems.length > 0 
        ? order.orderItems.map(item => `${item.quantity || 1}x ${item.name || 'Item'}`).join(', ')
        : '1x Custom Meal',
      totalAmount: order.totalAmount || 0,
      total: `$${(order.totalAmount || 0).toFixed(2)}`,
      image: order.orderItems?.[0]?.image || 'https://images.unsplash.com/photo-1541544741938-0af808871cc0?auto=format&fit=crop&w=400&q=80',
      deliveryStatus: order.status === 'Served' ? 'Delivered' : order.status === 'Ready' ? 'Ready for Pickup' : order.status === 'Preparing' ? 'Cooking' : 'Pending'
    }));

    return res.status(200).json({ success: true, orders: formattedOrders });
  } catch (error) {
    console.error('Fetch Orders Error:', error);
    return res.status(500).json({ message: 'Server error while fetching orders.' });
  }
});

// --- GET INCOMING ORDERS (GET /api/orders/incoming) ---
router.get('/incoming', async (req, res) => {
  try {
    const incoming = await Order.find({
      paymentStatus: 'Approved',
      status: { $in: ['Confirmed', 'Preparing', 'Ready'] }
    }).sort({ createdAt: -1 });
    return res.status(200).json({ success: true, orders: incoming });
  } catch (err) {
    console.error('Fetch Incoming Orders Error:', err);
    return res.status(500).json({ message: 'Server error while fetching incoming orders.' });
  }
});

// --- GET ACTIVE DRIVER ORDERS (GET /api/orders/driver/active) ---
router.get('/driver/active', async (req, res) => {
  try {
    const orders = await Order.find({ 
      serviceType: { $regex: /^delivery$/i }, 
      status: { $in: ['Ready', 'Ready for Pickup', 'Out for Delivery'] } 
    }).sort({ createdAt: -1 });
    return res.status(200).json(orders);
  } catch (err) {
    console.error('Fetch Driver Orders Error:', err);
    return res.status(500).json({ message: 'Server error while fetching driver delivery tasks.' });
  }
});

// --- GET ACTIVE WAITER ORDERS (GET /api/orders/waiter/active) ---
router.get('/waiter/active', async (req, res) => {
  try {
    const orders = await Order.find({ 
      serviceType: { $ne: 'delivery' }, 
      status: { $ne: 'Served' } 
    }).populate('table').sort({ createdAt: -1 });
    return res.status(200).json(orders);
  } catch (err) {
    console.error('Fetch Waiter Orders Error:', err);
    return res.status(500).json({ message: 'Server error while fetching waiter table tasks.' });
  }
});

// --- ORDERS WAITING FOR WAITER/CASHIER PAYMENT APPROVAL ---
router.get('/cashier/pending', async (req, res) => {
  try {
    const orders = await Order.find({
      paymentStatus: { $in: ['Pending', 'Paid'] },
      status: { $ne: 'Cancelled' }
    }).populate('customer').populate('paymentCollectedBy').sort({ createdAt: -1 });
    return res.status(200).json({ success: true, orders });
  } catch (err) {
    return res.status(500).json({ message: 'Server error while fetching pending payments.' });
  }
});

// --- CASHIER RECEIPT LEDGER ---
router.get('/cashier/ledger', async (req, res) => {
  try {
    const approved = await Order.find({ paymentStatus: 'Approved' })
      .populate('paymentApprovedBy', 'name email role')
      .populate('paymentCollectedFrom', 'name email role')
      .populate('waiter', 'name email role')
      .sort({ paymentApprovedAt: -1 });

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todayReceipts = approved.filter(order => order.paymentApprovedAt && new Date(order.paymentApprovedAt) >= todayStart);

    return res.status(200).json({
      success: true,
      todayTotal: todayReceipts.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0),
      todayCount: todayReceipts.length,
      receipts: approved.map(order => ({
        orderId: order._id,
        amount: Number(order.cashierReceipt?.amount || order.totalAmount || 0),
        cashierId: order.paymentApprovedBy?._id || order.cashierReceipt?.cashierId || null,
        cashierName: order.paymentApprovedBy?.name || order.cashierReceipt?.cashierName || 'Cashier',
        waiterId: order.paymentCollectedFrom?._id || order.waiter?._id || order.cashierReceipt?.waiterId || null,
        waiterName: order.paymentCollectedFrom?.name || order.waiter?.name || order.cashierReceipt?.waiterName || 'Waiter',
        acceptedAt: order.paymentApprovedAt || order.cashierReceipt?.acceptedAt || order.updatedAt,
        paymentMethod: order.paymentMethod,
        status: order.status
      }))
    });
  } catch (err) {
    return res.status(500).json({ message: 'Server error while fetching cashier ledger.' });
  }
});

// --- CREATE ORDER (POST /api/orders) ---
router.post('/', async (req, res) => {
  try {
    const { 
      customer, 
      table, 
      waiter, 
      serviceType, 
      deliveryAddress, 
      orderItems, 
      totalAmount, 
      specialInstructions, 
      paymentMethod, 
      paymentReference, 
      paymentStatus 
    } = req.body;

    // Resolve each cart line against the current menu item and snapshot its
    // name/image/price onto the order, so order history stays accurate even
    // if the menu item is later renamed, re-priced, or deleted.
    // NOTE: image field name (image/imageUrl/photo) is guessed defensively —
    // replace with the single real field once the MenuItem schema is confirmed.
    const resolvedItems = await Promise.all((orderItems || []).map(async (item) => {
      let menu = null;
      if (item.menuItem) {
        menu = await MenuItem.findById(item.menuItem).lean();
      }

      return {
        menuItem: item.menuItem || null,
        name: item.name || menu?.name || 'Item',
        image: item.image || menu?.image || menu?.imageUrl || menu?.photo || undefined,
        quantity: item.quantity,
        unitPrice: item.unitPrice ?? menu?.price ?? 0
      };
    }));

    const newOrder = new Order({
      customer,
      serviceType: serviceType || 'dine-in',
      table: table || null,
      waiter: waiter || null,
      deliveryAddress: deliveryAddress || { street: 'Main Road', city: 'Adama', latitude: 8.5410, longitude: 39.2705 },
      orderItems: resolvedItems,
      totalAmount: totalAmount || 0,
      specialInstructions: specialInstructions || '',
      paymentMethod: paymentMethod || 'telebirr',
      paymentReference: paymentReference || '',
      paymentStatus: paymentStatus || 'Pending',
      status: 'AwaitingPaymentApproval'
    });

    const saved = await newOrder.save();

    const io = req.app.get('io');
    if (io) io.emit('new_order_placed', saved);

    return res.status(201).json({ success: true, order: saved });
  } catch (err) {
    console.error('Create Order Error:', err);
    return res.status(500).json({ message: 'Server error while creating order.' });
  }
});

// --- ASSIGN DRIVER TO ORDER (PUT /api/orders/:id/assign-driver) ---
router.put('/:id/assign-driver', async (req, res) => {
  try {
    const { id } = req.params;
    const { driverId } = req.body;
    
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Order not found.' });

    order.driver = driverId;
    order.status = 'Out for Delivery';
    await order.save();

    const io = req.app.get('io');
    if (io) io.emit('order_status_updated', { id: order._id, status: order.status, driver: driverId });

    return res.status(200).json({ success: true, order });
  } catch (err) {
    console.error('Assign Driver Error:', err);
    return res.status(500).json({ message: 'Server error while assigning driver.' });
  }
});

// --- WAITER/CASHIER PAYMENT COLLECTION AND APPROVAL ---
router.put('/:id/payment-approval', async (req, res) => {
  try {
    const { approved, collectorId, approverId, waiterId, waiterName, cashierName, paymentReference, paymentStatus } = req.body;
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found.' });

    // If paymentStatus is explicitly provided, use it; otherwise use approved logic
    if (paymentStatus) {
      order.paymentStatus = paymentStatus;
    } else {
      order.paymentStatus = approved ? 'Approved' : 'Rejected';
    }
    
    order.paymentReference = paymentReference || order.paymentReference || '';
    const acceptedAt = (approved || paymentStatus === 'Approved' || paymentStatus === 'Paid') ? new Date() : null;
    order.paymentCollectedBy = collectorId || null;
    order.paymentCollectedFrom = waiterId || order.waiter || null;
    order.paymentApprovedBy = approverId || collectorId || null;
    order.paymentApprovedAt = acceptedAt;
    order.paymentReceivedAt = acceptedAt;

    if (approved || paymentStatus === 'Approved' || paymentStatus === 'Paid') {
      order.cashierReceipt = {
        amount: Number(order.totalAmount || 0),
        cashierId: approverId || collectorId || null,
        cashierName: cashierName || 'Cashier',
        waiterId: waiterId || order.waiter || null,
        waiterName: waiterName || 'Waiter',
        acceptedAt,
        paymentMethod: order.paymentMethod,
        orderId: String(order._id)
      };
    }

    if (approved || paymentStatus === 'Approved') {
      order.status = 'Confirmed';
    } else if (order.status !== 'Cancelled') {
      order.status = 'Pending';
    }

    await order.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('order_payment_updated', { id: order._id, paymentStatus: order.paymentStatus, status: order.status, order });
      if (approved || paymentStatus === 'Approved') io.emit('new_kitchen_order', order);
    }

    return res.status(200).json({ success: true, order });
  } catch (err) {
    return res.status(500).json({ message: 'Server error while updating payment approval.' });
  }
});

// --- UPDATE ORDER STATUS (PUT /api/orders/:id/status) ---
router.put('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: 'Order not found.' });

    const normalizedStatus = String(status || '').trim();
    const statusMap = {
      'Confirmed': 'Confirmed',
      'Preparing': 'Preparing',
      'Cooking': 'Preparing',
      'Ready': 'Ready',
      'Ready for Pickup': 'Ready',
      'Out for Delivery': 'Out for Delivery',
      'Served': 'Served',
      'Delivered': 'Served'
    };

    if (order.paymentStatus !== 'Approved' && ['Confirmed', 'Preparing', 'Ready', 'Out for Delivery', 'Served'].includes(statusMap[normalizedStatus])) {
      return res.status(400).json({ message: 'Payment must be approved before this order can proceed.' });
    }

    order.status = statusMap[normalizedStatus] || order.status;
    await order.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('order_status_updated', { id: order._id, status: order.status, order });
      if (order.status === 'Ready') {
        io.emit('food_ready', order);
        if (order.serviceType === 'dine-in') {
          io.emit('dine_in_order_ready', order);
        }
      }
      io.emit('new_kitchen_order', order);
    }

    return res.status(200).json({ success: true, order });
  } catch (err) {
    console.error('Update Order Status Error:', err);
    return res.status(500).json({ message: 'Server error while updating order status.' });
  }
});

module.exports = router;