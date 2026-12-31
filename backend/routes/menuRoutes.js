// backend/routes/menuRoutes.js
const express = require('express');
const router = express.Router();
const MenuItem = require('../models/MenuItem');
const { MANAGERS, optionalAuth, requireRole } = require('../middleware/auth');

const EDITABLE = ['name', 'category', 'description', 'price', 'preparationTime', 'image', 'availabilityStatus', 'rating', 'style'];
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'image/avif'];

const exactly = (value) => new RegExp(`^${String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

const pickFields = (body) => {
  const fields = {};
  for (const key of EDITABLE) if (body[key] !== undefined) fields[key] = body[key];
  // Edit forms send back the link we gave them. Saving it would replace the
  // real photo with a link to itself.
  if (/\/api\/menu\/[a-f0-9]{24}\/image/i.test(fields.image || '')) delete fields.image;
  return fields;
};

// Get menu items (with optional category and style filtering)
router.get('/', optionalAuth, async (req, res) => {
  const { category, style } = req.query;
  const match = {};
  if (category) match.category = exactly(category);
  if (style) match.$or = [{ cookingStyle: exactly(style) }, { style: exactly(style) }];
  // Only managers see dishes that are out of stock.
  if (!MANAGERS.includes(req.user?.role)) match.availabilityStatus = { $ne: false };
  res.json(await MenuItem.listLight(match));
});

// One dish's uploaded photo
router.get('/:id/image', async (req, res) => {
  const item = await MenuItem.findById(req.params.id).select('image').lean();
  const [, type, data] = /^data:([^;,]+);base64,(.+)$/s.exec(item?.image || '') || [];
  if (!data || !IMAGE_TYPES.includes(type.toLowerCase())) return res.status(404).json({ message: 'Image not found.' });
  // The link changes whenever the dish is edited, so it is safe to cache.
  res.set({
    'Content-Type': type,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  return res.send(Buffer.from(data, 'base64'));
});

router.post('/', requireRole(...MANAGERS), async (req, res) => {
  const created = await MenuItem.create(pickFields(req.body));
  const [item] = await MenuItem.listLight({ _id: created._id });
  res.status(201).json({ success: true, item });
});

router.put('/:id', requireRole(...MANAGERS), async (req, res) => {
  const doc = await MenuItem.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false, message: 'Menu item not found' });
  Object.assign(doc, pickFields(req.body));
  await doc.save();
  const [item] = await MenuItem.listLight({ _id: doc._id });
  return res.json({ success: true, item });
});

router.delete('/:id', requireRole(...MANAGERS), async (req, res) => {
  await MenuItem.findByIdAndDelete(req.params.id);
  res.json({ success: true, message: 'Menu item deleted' });
});

module.exports = router;
