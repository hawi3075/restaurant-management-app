const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Review = require('../models/Review');
const { MANAGERS, optionalAuth, requireAuth, requireRole } = require('../middleware/auth');

// List reviews, for one dish with ?itemId=. Managers also see rejected ones and emails.
router.get('/', optionalAuth, async (req, res) => {
  const isManager = MANAGERS.includes(req.user?.role);
  const filter = isManager ? {} : { status: { $ne: 'Rejected' } };
  if (req.query.itemId) {
    if (!mongoose.isValidObjectId(req.query.itemId)) return res.json([]);
    filter.menuItem = String(req.query.itemId);
  }
  const reviews = await Review.find(filter)
    .populate('user', isManager ? 'name email' : 'name')
    .populate('menuItem', 'name')
    .sort({ createdAt: -1 });
  return res.json(reviews);
});

router.get('/my-reviews', requireAuth, async (req, res) => {
  const reviews = await Review.find({ user: req.user.id }).populate('menuItem', 'name').sort({ createdAt: -1 });
  res.json({ success: true, reviews });
});

router.post('/', requireAuth, async (req, res) => {
  const { menuItemId, rating, comment } = req.body;
  const review = await Review.create({ user: req.user.id, menuItem: menuItemId, rating, comment });
  res.status(201).json({ success: true, review });
});

// Update review status / comment
router.put('/:id', requireRole(...MANAGERS), async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) return res.status(404).json({ success: false, message: 'Review not found' });
  if (req.body.status) review.status = req.body.status;
  if (req.body.comment) review.comment = req.body.comment;
  await review.save();
  return res.json({ success: true, review });
});

router.delete('/:id', requireRole(...MANAGERS), async (req, res) => {
  await Review.findByIdAndDelete(req.params.id);
  res.json({ success: true, message: 'Deleted' });
});

module.exports = router;
