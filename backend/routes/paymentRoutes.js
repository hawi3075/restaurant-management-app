const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const { requireAuth } = require('../middleware/auth');
const { emitOrder } = require('../utils/realtime');

const CHAPA_INITIALIZE_URL = 'https://api.chapa.co/v1/transaction/initialize';
const CHAPA_VERIFY_URL = 'https://api.chapa.co/v1/transaction/verify';

const getChapaSecret = () => process.env.CHAPA_SECRET_KEY || '';

const buildCallbackUrl = (req) =>
  process.env.CHAPA_CALLBACK_URL || `${req.protocol}://${req.get('host')}/api/payments/chapa/callback`;

const buildReturnUrl = (req, txRef) =>
  process.env.CHAPA_RETURN_URL || `${req.get('origin') || 'http://localhost:8081'}/?payment=chapa&tx_ref=${encodeURIComponent(txRef)}`;

async function verifyChapaTransaction(txRef) {
  const response = await fetch(`${CHAPA_VERIFY_URL}/${encodeURIComponent(txRef)}`, {
    headers: { Authorization: `Bearer ${getChapaSecret()}` },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to verify Chapa transaction.');
  return data;
}

// Confirms the payment with Chapa. A waiter still approves the order, and the
// cashier still confirms the money, the same as every other payment method.
async function confirmPayment(req, res, txRef) {
  if (!getChapaSecret()) return res.status(503).json({ success: false, message: 'Chapa payments are not configured.' });

  const order = await Order.findOne({ paymentReference: String(txRef), paymentMethod: 'chapa' });
  // Our references contain the order id, so one payment can't be reused for another order.
  if (!order || !String(txRef).startsWith(`MEAD-${order._id}-`)) {
    return res.status(404).json({ success: false, message: 'Order not found for this payment.' });
  }

  const { data } = await verifyChapaTransaction(txRef);
  const paid = String(data?.status || '').toLowerCase() === 'success'
    && String(data?.currency || '').toUpperCase() === 'ETB'
    && Number(data?.amount) + 0.01 >= order.totalAmount;

  if (paid && order.paymentStatus === 'Pending') {
    order.paymentStatus = 'Paid';
    order.paymentReceivedAt = new Date();
    await order.save();
    emitOrder(req, 'order_payment_updated', order);
  }
  return res.json({ success: paid, paymentStatus: order.paymentStatus });
}

router.post('/chapa/initiate', requireAuth, async (req, res) => {
  if (!getChapaSecret()) return res.status(503).json({ success: false, message: 'Chapa payments are not configured.' });

  const { orderId, email, first_name, last_name, phone_number } = req.body;
  const order = await Order.findOne({ _id: String(orderId), customer: req.user.id });
  if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
  if (order.paymentStatus !== 'Pending') return res.status(400).json({ success: false, message: 'This order does not need a payment.' });

  const txRef = `MEAD-${order._id}-${Date.now()}`;
  const firstName = first_name || req.user.name;
  const response = await fetch(CHAPA_INITIALIZE_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getChapaSecret()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: String(order.totalAmount),
      currency: 'ETB',
      email: email || req.user.email,
      first_name: firstName,
      last_name: last_name || firstName,
      phone_number: phone_number || undefined,
      tx_ref: txRef,
      callback_url: buildCallbackUrl(req),
      return_url: buildReturnUrl(req, txRef),
      customization: { title: 'Order Payment', description: 'Lehem Caffe and Restaurant order' },
    }),
  });

  const data = await response.json();
  if (!response.ok || data.status !== 'success') {
    const message = typeof data.message === 'string' ? data.message : 'Unable to initialize Chapa payment.';
    return res.status(400).json({ success: false, message });
  }

  order.paymentMethod = 'chapa';
  order.paymentReference = txRef;
  await order.save();
  return res.json({ success: true, checkout_url: data.data?.checkout_url, tx_ref: txRef, data: data.data });
});

router.get('/chapa/verify/:txRef', requireAuth, (req, res) => confirmPayment(req, res, req.params.txRef));

// Called by Chapa. Nothing in the request is trusted: we ask Chapa directly.
router.get('/chapa/callback', (req, res) => {
  const txRef = req.query.trx_ref || req.query.tx_ref;
  if (!txRef) return res.status(400).json({ success: false, message: 'trx_ref is required.' });
  return confirmPayment(req, res, txRef);
});

module.exports = router;
