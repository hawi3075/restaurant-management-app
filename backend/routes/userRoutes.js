const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { MANAGERS, ROLES, normalizeRole, requireAuth, requireRole, manageError } = require('../middleware/auth');
const { emailTaken, getProfile, updateProfile } = require('../utils/profile');
const { emitToUser } = require('../utils/realtime');

// Signed-in user's own profile. Must stay above the /:id routes.
router.get('/profile', requireAuth, getProfile);
router.put('/profile', requireAuth, updateProfile);

router.use(requireRole(...MANAGERS));

// Get users (optionally filter by role)
router.get('/', async (req, res) => {
  const filter = typeof req.query.role === 'string' ? { role: req.query.role } : {};
  res.json(await User.find(filter).select('-password').sort({ createdAt: -1 }));
});

// Update user (role, active, contact details)
router.put('/:id', async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });

  const updates = req.body;
  const role = updates.role ? normalizeRole(updates.role) : null;
  if (role && !ROLES.includes(role)) return res.status(400).json({ success: false, message: 'Unknown role.' });

  const denied = manageError(req.user, user, role);
  if (denied) return res.status(403).json({ success: false, message: denied });
  if (String(user._id) === req.user.id && (updates.active === false || (role && role !== req.user.role))) {
    return res.status(400).json({ success: false, message: 'You cannot deactivate or change the role of your own account.' });
  }
  if (typeof updates.email === 'string' && await emailTaken(updates.email.trim(), user._id)) {
    return res.status(409).json({ success: false, message: 'That email is already in use.' });
  }

  if (role) user.role = role;
  if (typeof updates.active === 'boolean') user.active = updates.active;
  if (typeof updates.deliveryApproved === 'boolean') user.deliveryApproved = updates.deliveryApproved;
  for (const field of ['name', 'email', 'phone', 'profileImage', 'shift']) {
    if (typeof updates[field] === 'string') user[field] = updates[field].trim();
  }
  const deliveryChanged = user.isModified('deliveryApproved');
  await user.save();
  if (deliveryChanged) emitToUser(req, user._id, 'delivery_access_updated', { approved: user.deliveryApproved });

  const out = user.toObject();
  delete out.password;
  return res.json({ success: true, user: out });
});

// Delete user
router.delete('/:id', async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  if (String(user._id) === req.user.id) return res.status(400).json({ success: false, message: 'You cannot delete your own account.' });
  if (normalizeRole(user.role) === 'superadmin') return res.status(403).json({ success: false, message: 'The super-admin account cannot be deleted.' });
  const denied = manageError(req.user, user);
  if (denied) return res.status(403).json({ success: false, message: denied });
  await user.deleteOne();
  return res.json({ success: true, message: 'Deleted' });
});

module.exports = router;
