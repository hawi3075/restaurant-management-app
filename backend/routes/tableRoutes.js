const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const Table = require('../models/Table');
const WaiterCall = require('../models/WaiterCall');
const { MANAGERS, requireRole } = require('../middleware/auth');
const { emitToStaff } = require('../utils/realtime');

router.get('/', async (req, res) => {
  res.json({ success: true, tables: await Table.find().sort({ tableNumber: 1 }) });
});

const newCode = () => crypto.randomBytes(6).toString('hex');

// For printing the QR codes. Tables made before QR codes get theirs here.
router.get('/codes', requireRole(...MANAGERS), async (req, res) => {
  for (const { _id } of await Table.find({ code: null }).select('_id')) {
    await Table.updateOne({ _id, code: null }, { code: newCode() });
  }
  res.json({ success: true, tables: await Table.find().select('+code').sort({ tableNumber: 1 }) });
});

router.post('/', requireRole(...MANAGERS), async (req, res) => {
  const { tableNumber, capacity } = req.body;
  if (await Table.exists({ tableNumber: Number(tableNumber) || -1 })) {
    return res.status(409).json({ message: `Table ${Number(tableNumber)} already exists.` });
  }
  const table = await Table.create({ tableNumber, capacity, code: newCode() });
  return res.status(201).json({ success: true, table });
});

router.put('/:id', requireRole('waiter', ...MANAGERS), async (req, res) => {
  const table = await Table.findById(req.params.id);
  if (!table) return res.status(404).json({ message: 'Table not found.' });
  if (req.body.status) table.status = req.body.status;
  await table.save();
  emitToStaff(req, 'table_status_updated', { id: table._id, status: table.status, tableNumber: table.tableNumber });
  return res.json({ success: true, table });
});

router.delete('/:id', requireRole(...MANAGERS), async (req, res) => {
  await Table.findByIdAndDelete(req.params.id);
  await WaiterCall.deleteMany({ table: req.params.id, open: true });
  res.json({ success: true, message: 'Deleted' });
});

module.exports = router;
