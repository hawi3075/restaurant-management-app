const express = require('express');
const router = express.Router();
const SupportMessage = require('../models/SupportMessage');
const { MANAGERS, requireAuth, requireRole } = require('../middleware/auth');

// List all support tickets for managers
router.get(['/', '/all', '/manager/tickets'], requireRole(...MANAGERS), async (req, res) => {
  const tickets = await SupportMessage.find().sort({ createdAt: -1 });
  res.json({ success: true, tickets, messages: tickets });
});

// The signed-in user's own tickets
router.get('/my-tickets', requireAuth, async (req, res) => {
  const tickets = await SupportMessage.find({ $or: [{ user: req.user.id }, { email: req.user.email }] }).sort({ createdAt: -1 });
  res.json({ success: true, tickets, messages: tickets });
});

router.post('/', requireAuth, async (req, res) => {
  const { subject, message } = req.body;
  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ success: false, message: 'Support message is required.' });
  }
  const ticket = await SupportMessage.create({
    name: req.user.name,
    email: req.user.email,
    subject: subject || undefined,
    message: message.trim(),
    user: req.user.id,
  });
  return res.status(201).json({ success: true, message: 'Support ticket created successfully.', ticket, data: ticket });
});

// Manager reply (handles multiple path aliases and field name options)
router.put(['/:id', '/:id/respond', '/manager/reply/:id'], requireRole(...MANAGERS), async (req, res) => {
  const { managerResponse, reply, status } = req.body;
  const ticket = await SupportMessage.findById(req.params.id);
  if (!ticket) return res.status(404).json({ success: false, message: 'Support ticket not found.' });

  ticket.managerResponse = managerResponse || reply || '';
  ticket.reply = ticket.managerResponse;
  ticket.status = status || 'Resolved';
  await ticket.save();
  return res.json({ success: true, message: 'Response updated successfully', ticket, data: ticket });
});

module.exports = router;
