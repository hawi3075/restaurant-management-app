const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Table = require('../models/Table');
const User = require('../models/User');
const WaiterCall = require('../models/WaiterCall');
const { MANAGERS, requireAuth, requireRole } = require('../middleware/auth');
const { emitToStaff } = require('../utils/realtime');
const { isPushToken, alertWaiters } = require('../utils/push');

const ADMIN_AFTER = 3 * 60 * 1000; // No waiter answered: the admin is told
const FORGET_AFTER = 60 * 60 * 1000;
const JUST_ANSWERED = 60 * 1000;
const PHONES_EACH = 5;

// The time is checked on every request, so a server restart can't lose the 3 minutes
const view = (call) => ({
  id: call._id,
  tableNumber: call.tableNumber,
  status: call.status,
  answeredByName: call.answeredByName,
  createdAt: call.createdAt,
  waitingSeconds: Math.max(0, Math.round((Date.now() - call.createdAt) / 1000)),
  late: call.open && Date.now() - call.createdAt >= ADMIN_AFTER,
});

// The secret code printed in the QR proves that the customer scanned this table
const findTable = ({ table, code }) => (
  typeof code === 'string' && code ? Table.findOne({ tableNumber: Number(table) || -1, code }) : null
);

const badCode = (res) => res.status(404).json({ success: false, message: 'This table code is not valid. Please ask our staff for help.' });

// --- CUSTOMER CALLS A WAITER (POST /api/calls) --- no sign-in needed
router.post('/', async (req, res) => {
  const table = await findTable(req.body);
  if (!table) return badCode(res);

  const now = Date.now();
  await WaiterCall.updateMany(
    { table: table._id, open: true, createdAt: { $lt: new Date(now - FORGET_AFTER) } },
    { open: false, status: 'Missed', closedAt: new Date() }
  );
  // A friend at the same table scanning too should not call a second waiter
  const current = () => WaiterCall.findOne({
    table: table._id,
    $or: [{ open: true }, { status: 'Accepted', closedAt: { $gt: new Date(now - JUST_ANSWERED) } }],
  }).sort({ createdAt: -1 });

  let call = await current();
  if (call) return res.json({ success: true, call: view(call) });
  try {
    call = await WaiterCall.create({ table: table._id, tableNumber: table.tableNumber });
  } catch (error) {
    if (error.code !== 11000) throw error;
    call = await current();
    return res.json({ success: true, call: view(call) });
  }
  emitToStaff(req, 'waiter_called', view(call));
  alertWaiters(call);
  return res.status(201).json({ success: true, call: view(call) });
});

// --- CALLS NOBODY HAS ANSWERED YET (GET /api/calls) ---
router.get('/', requireRole('waiter', ...MANAGERS), async (req, res) => {
  const calls = await WaiterCall.find({ open: true, createdAt: { $gt: new Date(Date.now() - FORGET_AFTER) } }).sort({ createdAt: 1 });
  res.json({ success: true, calls: calls.map(view) });
});

// --- THE CUSTOMER'S PAGE CHECKS ITS CALL (GET /api/calls/:id) ---
router.get('/:id', async (req, res) => {
  const call = mongoose.isValidObjectId(req.params.id) && await WaiterCall.findById(req.params.id);
  if (!call) return res.status(404).json({ success: false, message: 'Call not found.' });
  return res.json({ success: true, call: view(call) });
});

// --- ALERTS ON A WAITER'S LOCKED PHONE (PUT to start, DELETE on sign-out) ---
router.put('/phone', requireRole('waiter'), async (req, res) => {
  const { pushToken } = req.body;
  if (!isPushToken(pushToken)) return res.status(400).json({ success: false, message: 'This phone cannot get alerts.' });
  // A shared phone belongs to whoever signed in last
  await User.updateMany({ pushTokens: pushToken }, { $pull: { pushTokens: pushToken } });
  await User.updateOne({ _id: req.user.id }, { $push: { pushTokens: { $each: [pushToken], $slice: -PHONES_EACH } } });
  return res.json({ success: true });
});

router.delete('/phone', requireAuth, async (req, res) => {
  if (isPushToken(req.body.pushToken)) {
    await User.updateOne({ _id: req.user.id }, { $pull: { pushTokens: req.body.pushToken } });
  }
  res.json({ success: true });
});

// --- CUSTOMER NO LONGER NEEDS A WAITER (PUT /api/calls/:id/cancel) ---
router.put('/:id/cancel', async (req, res) => {
  const table = await findTable(req.body);
  if (!table) return badCode(res);
  const call = await WaiterCall.findOneAndUpdate(
    { _id: req.params.id, table: table._id, open: true },
    { open: false, status: 'Cancelled', closedAt: new Date() },
    { returnDocument: 'after' }
  ) || await WaiterCall.findOne({ _id: req.params.id, table: table._id });
  if (!call) return res.status(404).json({ success: false, message: 'Call not found.' });
  emitToStaff(req, 'waiter_call_closed', view(call));
  return res.json({ success: true, call: view(call) });
});

// --- "I'M COMING" (PUT /api/calls/:id/accept) ---
router.put('/:id/accept', requireRole('waiter', ...MANAGERS), async (req, res) => {
  // Matching on open means only the first person gets the table
  const call = await WaiterCall.findOneAndUpdate(
    { _id: req.params.id, open: true },
    { open: false, status: 'Accepted', answeredBy: req.user.id, answeredByName: req.user.name, closedAt: new Date() },
    { returnDocument: 'after' }
  );
  if (!call) {
    const current = await WaiterCall.findById(req.params.id);
    if (!current) return res.status(404).json({ success: false, message: 'Call not found.' });
    return res.status(409).json({
      success: false,
      message: current.status === 'Accepted'
        ? `${current.answeredByName} is already going to this table.`
        : 'The customer no longer needs a waiter.',
    });
  }
  emitToStaff(req, 'waiter_call_closed', view(call));
  return res.json({ success: true, call: view(call) });
});

module.exports = router;
