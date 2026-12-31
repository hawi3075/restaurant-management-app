const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const ROLES = ['customer', 'waiter', 'kitchen', 'driver', 'cashier', 'manager', 'admin', 'superadmin'];
const MANAGERS = ['manager', 'admin', 'superadmin'];
const STAFF = ROLES.filter((role) => role !== 'customer');

// Some screens create staff with a job title instead of a role name.
const ROLE_ALIASES = {
  chef: 'kitchen',
  'head chef': 'kitchen',
  cook: 'kitchen',
  delivery: 'driver',
  'delivery driver': 'driver',
  'super admin': 'superadmin',
};

const normalizeRole = (role) => {
  const value = String(role || 'customer').toLowerCase().trim();
  return ROLE_ALIASES[value] || value;
};

let secret = process.env.JWT_SECRET;
if (!secret) {
  // Never fall back to a known value: anyone could then forge a token.
  secret = crypto.randomBytes(48).toString('hex');
  console.warn('JWT_SECRET is not set. Using a temporary one: everyone is signed out when the server restarts.');
}

const signToken = (user) => jwt.sign({ id: String(user._id) }, secret, { expiresIn: '7d' });

// The role and active flag are read from the database on every request, so
// demoting or deactivating someone takes effect immediately.
const userFromToken = async (token) => {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  const user = await User.findById(payload.id);
  if (!user || user.active === false) return null;
  return { id: String(user._id), role: normalizeRole(user.role), name: user.name, email: user.email };
};

const bearerToken = (req) => {
  const [scheme, token] = String(req.headers.authorization || '').split(' ');
  return scheme === 'Bearer' ? token : null;
};

const optionalAuth = async (req, res, next) => {
  req.user = await userFromToken(bearerToken(req));
  next();
};

const requireAuth = async (req, res, next) => {
  req.user = await userFromToken(bearerToken(req));
  if (!req.user) return res.status(401).json({ success: false, message: 'Please sign in again.' });
  next();
};

const requireRole = (...roles) => [
  requireAuth,
  (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'You do not have permission to do this.' });
    }
    next();
  },
];

// Returns a reason why `actor` may not change `target`, or null if allowed.
// Only a super-admin may create, change or remove manager-level accounts.
const manageError = (actor, target, newRole) => {
  if (actor.role === 'superadmin') return null;
  if (target && MANAGERS.includes(normalizeRole(target.role)) && String(target._id) !== actor.id) {
    return 'Only a super-admin can change manager or admin accounts.';
  }
  if (newRole && MANAGERS.includes(newRole) && (!target || normalizeRole(target.role) !== newRole)) {
    return 'Only a super-admin can give manager or admin access.';
  }
  return null;
};

module.exports = {
  ROLES, MANAGERS, STAFF, normalizeRole, signToken, userFromToken,
  optionalAuth, requireAuth, requireRole, manageError,
};
