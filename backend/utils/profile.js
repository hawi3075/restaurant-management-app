const User = require('../models/User');
const { normalizeRole } = require('../middleware/auth');

const publicUser = (user) => ({
  id: user._id,
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || '',
  address: user.address || '',
  shift: user.shift || '',
  profileImage: user.profileImage || '',
  active: user.active,
  deliveryApproved: Boolean(user.deliveryApproved),
  role: normalizeRole(user.role),
});

// Ana@x.com and ana@x.com are the same address. An exact match wins if old accounts differ only in capitals
const sameEmail = (email, more = {}) => User.find({ email, ...more }).collation({ locale: 'en', strength: 2 });
const findByEmail = async (email, fields = '') => {
  const users = await sameEmail(email).select(fields);
  return users.find((user) => user.email === email) || users[0] || null;
};

const emailTaken = async (email, exceptId) =>
  (await sameEmail(email, exceptId ? { _id: { $ne: exceptId } } : {}).select('_id').limit(1)).length > 0;

const validEmail = (email) => typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

const getProfile = async (req, res) => {
  const user = await User.findById(req.user.id);
  res.json({ success: true, user: publicUser(user) });
};

const updateProfile = async (req, res) => {
  const user = await User.findById(req.user.id);
  const { name, email, phone, address, profileImage } = req.body;

  if (typeof email === 'string' && email.trim() && email.trim() !== user.email) {
    if (!validEmail(email)) return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    if (await emailTaken(email.trim(), user._id)) {
      return res.status(409).json({ success: false, message: 'That email is already in use.' });
    }
    user.email = email.trim();
  }
  if (typeof name === 'string' && name.trim()) user.name = name.trim();
  if (typeof phone === 'string') user.phone = phone.trim();
  if (typeof address === 'string') user.address = address.trim();
  // blob: and file: addresses only work on the device that picked the photo.
  if (typeof profileImage === 'string' && /^(data:image\/|https?:\/\/|$)/.test(profileImage)) {
    user.profileImage = profileImage;
  }

  await user.save();
  res.json({ success: true, message: 'Profile updated successfully.', user: publicUser(user) });
};

module.exports = { publicUser, emailTaken, findByEmail, validEmail, getProfile, updateProfile };
