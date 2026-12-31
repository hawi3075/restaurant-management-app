const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { MANAGERS, STAFF, ROLES, normalizeRole, requireRole, manageError } = require('../middleware/auth');
const { publicUser, emailTaken, validEmail } = require('../utils/profile');

router.use(requireRole(...MANAGERS));

// Get all staff (exclude customers)
router.get('/', async (req, res) => {
  const staff = await User.find({ role: { $ne: 'customer' } }).select('-password');
  res.json({ success: true, staff });
});

// Create staff member
router.post('/', async (req, res) => {
  const { name, email, password, phone, shift } = req.body;
  const role = normalizeRole(req.body.role);
  if (![name, email, password, req.body.role].every((value) => typeof value === 'string' && value.trim())) {
    return res.status(400).json({ message: 'Missing required fields.' });
  }
  if (!validEmail(email)) return res.status(400).json({ message: 'Please enter a valid email address.' });
  if (!STAFF.includes(role)) return res.status(400).json({ message: `Unknown staff role "${req.body.role}".` });
  if (password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters.' });

  const denied = manageError(req.user, null, role);
  if (denied) return res.status(403).json({ message: denied });
  if (await emailTaken(email.trim())) return res.status(400).json({ message: 'User already exists.' });

  const user = await User.create({
    name: name.trim(),
    email: email.trim(),
    password: await bcrypt.hash(password, 10),
    role,
    phone: typeof phone === 'string' ? phone.trim() : '',
    shift: typeof shift === 'string' ? shift : '',
  });
  return res.status(201).json({ success: true, user: publicUser(user) });
});

// Update staff
router.put('/:id', async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: 'User not found.' });

  const updates = req.body;
  const role = updates.role ? normalizeRole(updates.role) : null;
  if (role && !ROLES.includes(role)) return res.status(400).json({ message: `Unknown role "${updates.role}".` });
  const denied = manageError(req.user, user, role);
  if (denied) return res.status(403).json({ message: denied });
  if (String(user._id) === req.user.id && (updates.active === false || (role && role !== req.user.role))) {
    return res.status(400).json({ message: 'You cannot deactivate or change the role of your own account.' });
  }
  if (typeof updates.email === 'string' && await emailTaken(updates.email.trim(), user._id)) {
    return res.status(409).json({ message: 'That email is already in use.' });
  }

  if (role) user.role = role;
  if (typeof updates.active === 'boolean') user.active = updates.active;
  for (const field of ['name', 'email', 'phone', 'shift']) {
    if (typeof updates[field] === 'string') user[field] = updates[field].trim();
  }
  if (typeof updates.password === 'string' && updates.password) {
    if (updates.password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    user.password = await bcrypt.hash(updates.password, 10);
  }
  await user.save();
  return res.json({ success: true, user: publicUser(user) });
});

// Delete staff
router.delete('/:id', async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: 'Staff not found.' });
  if (normalizeRole(user.role) === 'superadmin') return res.status(403).json({ message: 'The super-admin account cannot be deleted.' });
  if (String(user._id) === req.user.id) return res.status(400).json({ message: 'You cannot delete your own account.' });
  const denied = manageError(req.user, user);
  if (denied) return res.status(403).json({ message: denied });
  await user.deleteOne();
  return res.json({ success: true, message: 'Staff deleted.' });
});

module.exports = router;
