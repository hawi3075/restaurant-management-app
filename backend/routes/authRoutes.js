const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('../models/User');
const sendEmail = require('../utils/sendEmail');
const { requireAuth, signToken, normalizeRole } = require('../middleware/auth');
const { publicUser, validEmail, getProfile, updateProfile } = require('../utils/profile');

const MIN_PASSWORD_LENGTH = 6;
const GOOGLE_CLIENT_IDS = (process.env.GOOGLE_CLIENT_ID
  || '801403267793-ktbmci8hevllseach2e5jn101dgpf4mc.apps.googleusercontent.com').split(',').map((id) => id.trim());

const REDIRECT_ROUTES = {
  manager: 'ManagerDashboard',
  admin: 'ManagerDashboard',
  kitchen: 'KitchenDashboard',
  waiter: 'WaiterDashboard',
  driver: 'DriverDashboard',
  cashier: 'CashierDashboard',
  superadmin: 'SuperAdminDashboard',
  customer: 'CustomerLanding',
};

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const weakPassword = (password) => typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH;

const sendSession = (res, status, user, message) => res.status(status).json({
  success: true,
  message,
  token: signToken(user),
  user: publicUser(user),
  navigateTo: REDIRECT_ROUTES[normalizeRole(user.role)] || 'CustomerLanding',
});

router.post('/login', async (req, res) => {
  const email = text(req.body.email) || text(req.body.username);
  const { password } = req.body;
  if (!email || typeof password !== 'string' || !password) {
    return res.status(400).json({ message: 'Please provide email and password.' });
  }

  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(400).json({ message: 'Invalid email or password.' });
  }
  if (user.active === false) {
    return res.status(403).json({ message: 'This account has been deactivated.' });
  }
  return sendSession(res, 200, user, 'Signed in.');
});

// Public sign-up always creates a customer. Staff are added through /api/staff.
const handleRegister = async (req, res) => {
  const name = text(req.body.name);
  const email = text(req.body.email);
  const { password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Name, email and password are required.' });
  }
  if (!validEmail(email)) return res.status(400).json({ message: 'Please enter a valid email address.' });
  if (weakPassword(password)) {
    return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }
  if (await User.exists({ email })) {
    return res.status(400).json({ message: 'This user already exists.' });
  }

  const user = await User.create({
    name,
    email,
    password: await bcrypt.hash(password, 10),
    phone: text(req.body.phone),
    role: 'customer',
  });
  return sendSession(res, 201, user, 'User registered successfully.');
};
router.post('/signup', handleRegister);
router.post('/register', handleRegister);

// Ask Google who the token belongs to, and check it was issued for this app.
const verifyGoogleToken = async (accessToken) => {
  const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`);
  if (!response.ok) return null;
  const info = await response.json();
  if (!GOOGLE_CLIENT_IDS.includes(info.aud) || !info.email || String(info.email_verified) !== 'true') return null;
  return info;
};

router.post('/google', async (req, res) => {
  const accessToken = text(req.body.accessToken);
  if (!accessToken) return res.status(400).json({ message: 'Google access token is required.' });

  const google = await verifyGoogleToken(accessToken);
  if (!google) return res.status(401).json({ message: 'Google sign-in could not be verified.' });

  let user = await User.findOne({ email: google.email });
  if (!user) {
    user = await User.create({
      name: text(req.body.name) || 'Google User',
      email: google.email,
      password: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10),
      role: 'customer',
    });
  }
  if (user.active === false) return res.status(403).json({ message: 'This account has been deactivated.' });
  return sendSession(res, 200, user, 'Signed in with Google.');
});

router.post('/forgot-password', async (req, res) => {
  const email = text(req.body.email);
  if (!email) return res.status(400).json({ message: 'Email address is required.' });

  // Same answer whether or not the account exists, so emails can't be probed.
  const done = () => res.json({ message: 'If that email has an account, reset instructions have been sent.' });
  const user = await User.findOne({ email }).select('+resetPasswordToken +resetPasswordExpires');
  if (!user) return done();

  const token = crypto.randomBytes(32).toString('hex');
  user.resetPasswordToken = hashToken(token);
  user.resetPasswordExpires = Date.now() + 3600000;
  await user.save();

  try {
    await sendEmail({
      email: user.email,
      subject: 'Password Reset Instructions - Lehem Caffe and Restaurant',
      message: `Hello,\n\nYou requested a password reset for your Lehem Caffe and Restaurant account. Your reset token is:\n\n${token}\n\nCopy and paste this into your app. It expires in one hour.`,
    });
  } catch (error) {
    console.error('Forgot Password Email Error:', error.message);
    return res.status(500).json({ message: 'Failed to send email. Check server configuration.' });
  }
  return done();
});

router.post('/reset-password/:token', async (req, res) => {
  const { newPassword } = req.body;
  if (weakPassword(newPassword)) {
    return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }

  const user = await User.findOne({
    resetPasswordToken: hashToken(req.params.token.trim()),
    resetPasswordExpires: { $gt: Date.now() },
  }).select('+resetPasswordToken +resetPasswordExpires');
  if (!user) return res.status(400).json({ message: 'Password reset token is invalid or has expired.' });

  user.password = await bcrypt.hash(newPassword, 10);
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();
  return res.json({ message: 'Password has been successfully updated.' });
});

router.get('/profile', requireAuth, getProfile);
router.put('/profile', requireAuth, updateProfile);
router.put('/address', requireAuth, (req, res) => {
  req.body = { address: req.body.address };
  return updateProfile(req, res);
});

module.exports = router;
