// Needs a local MongoDB. Uses its own database, which is wiped on every run.
const TEST_DB = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/mead_test';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(TEST_DB)) throw new Error('Tests only run against a local database.');
process.env.JWT_SECRET = 'test-secret';
process.env.CHAPA_SECRET_KEY = 'test-key';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { io: connect } = require('socket.io-client');
const { server } = require('../server');
const User = require('../models/User');
const MenuItem = require('../models/MenuItem');
const Order = require('../models/Order');
const Table = require('../models/Table');
const WaiterCall = require('../models/WaiterCall');

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const tokens = {};
const ids = {};
let base;
let shiro;
let kitfo;

const call = async (method, path, { as, body } = {}) => {
  const response = await realFetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(as ? { Authorization: `Bearer ${tokens[as] || as}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, headers: response.headers, data: await response.json().catch(() => null) };
};
const realFetch = globalThis.fetch;
const login = (email, password) => call('POST', '/api/auth/login', { body: { email, password } });
const order = (as, extra = {}) => call('POST', '/api/orders', {
  as, body: { serviceType: 'dine-in', table: '5', orderItems: [{ menuItem: shiro._id, quantity: 2 }], ...extra },
});
const setStatus = (as, id, status) => call('PUT', `/api/orders/${id}/status`, { as, body: { status } });
const approve = (as, id) => call('PUT', `/api/orders/${id}/approve`, { as });
const collect = (as, id) => call('PUT', `/api/orders/${id}/collect-payment`, { as });
const confirm = (as, id, body = {}) => call('PUT', `/api/orders/${id}/payment-approval`, { as, body });

before(async () => {
  await mongoose.connect(TEST_DB);
  await mongoose.connection.dropDatabase();
  await User.init();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  const password = await bcrypt.hash('secret123', 4);
  for (const role of ['customer', 'waiter', 'kitchen', 'driver', 'cashier', 'manager', 'superadmin']) {
    const user = await User.create({ name: role, email: `${role}@test.com`, password, role });
    ids[role] = String(user._id);
    tokens[role] = (await login(user.email, 'secret123')).data.token;
  }
  tokens.other = (await call('POST', '/api/auth/signup', { body: { name: 'Other', email: 'other@test.com', password: 'secret123' } })).data.token;
  shiro = await MenuItem.create({ name: 'Shiro', category: 'Lunch', style: 'Traditional', price: 150, image: PIXEL });
  kitfo = await MenuItem.create({ name: 'Kitfo', category: 'Dinner', style: 'Traditional', price: 900, availabilityStatus: false });
  await Table.create({ tableNumber: 5, capacity: 4 });
});

after(async () => {
  globalThis.fetch = realFetch;
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.closeAllConnections();
  server.close();
});

test('private routes reject missing, fake and customer tokens', async () => {
  const routes = [
    ['GET', '/api/users'], ['GET', '/api/staff'], ['GET', '/api/admin/metrics'], ['GET', '/api/admin/orders'],
    ['GET', '/api/inventory'], ['GET', '/api/support'], ['GET', '/api/orders'], ['GET', '/api/orders/incoming'],
    ['GET', '/api/orders/cashier/pending'], ['GET', '/api/orders/cashier/ledger'], ['GET', '/api/orders/waiter/active'],
    ['GET', '/api/orders/driver/active'], ['POST', '/api/menu'], ['PUT', `/api/menu/${shiro._id}`],
    ['DELETE', `/api/menu/${shiro._id}`], ['DELETE', `/api/users/${ids.waiter}`], ['PUT', `/api/users/${ids.customer}`],
    ['POST', '/api/staff'], ['POST', '/api/tables'], ['PUT', `/api/orders/${shiro._id}/status`],
    ['PUT', `/api/orders/${shiro._id}/payment-approval`], ['PUT', `/api/orders/${shiro._id}/approve`],
    ['PUT', `/api/orders/${shiro._id}/collect-payment`], ['GET', '/api/admin/revenue'], ['GET', '/api/orders/waiter/audit'], ['DELETE', `/api/reviews/${shiro._id}`],
  ];
  for (const [method, path] of routes) {
    assert.equal((await call(method, path)).status, 401, `${method} ${path} without a token`);
    assert.equal((await call(method, path, { as: 'sample-jwt-token-xyz' })).status, 401, `${method} ${path} with a fake token`);
    assert.equal((await call(method, path, { as: 'customer' })).status, 403, `${method} ${path} as a customer`);
  }
});

test('sign-up cannot choose a role', async () => {
  const { status, data } = await call('POST', '/api/auth/signup', {
    body: { name: 'Eve', email: 'eve@test.com', password: 'secret123', role: 'superadmin' },
  });
  assert.equal(status, 201);
  assert.equal(data.user.role, 'customer');
});

test('sign-up needs a real email address', async () => {
  const { status } = await call('POST', '/api/auth/signup', { body: { name: 'X', email: 'secret123', password: 'secret123' } });
  assert.equal(status, 400);
});

test('login rejects bad passwords, query objects and deactivated accounts', async () => {
  assert.equal((await login('waiter@test.com', 'wrong')).status, 400);
  assert.equal((await login({ $ne: null }, 'secret123')).status, 400);
  const user = await User.create({ name: 'Gone', email: 'gone@test.com', password: await bcrypt.hash('secret123', 4), role: 'waiter' });
  const { token } = (await login('gone@test.com', 'secret123')).data;
  await User.updateOne({ _id: user._id }, { active: false });
  assert.equal((await login('gone@test.com', 'secret123')).status, 403);
  assert.equal((await call('GET', '/api/auth/profile', { as: token })).status, 401);
});

test('Google sign-in needs a token Google confirms for this app', async () => {
  assert.equal((await call('POST', '/api/auth/google', { body: { email: 'manager@test.com' } })).status, 400);
  const answers = {
    good: { aud: '801403267793-ktbmci8hevllseach2e5jn101dgpf4mc.apps.googleusercontent.com', email: 'g@test.com', email_verified: 'true' },
    otherApp: { aud: 'someone-else', email: 'manager@test.com', email_verified: 'true' },
  };
  globalThis.fetch = async (url) => ({ ok: true, json: async () => answers[new URL(url).searchParams.get('access_token')] });
  try {
    assert.equal((await call('POST', '/api/auth/google', { body: { accessToken: 'otherApp' } })).status, 401);
    const good = await call('POST', '/api/auth/google', { body: { accessToken: 'good', email: 'manager@test.com' } });
    assert.equal(good.data.user.email, 'g@test.com');
  } finally { globalThis.fetch = realFetch; }
});

test('user lists never expose password or reset data', async () => {
  await User.updateOne({ _id: ids.customer }, { resetPasswordToken: 'leak-me', resetPasswordExpires: new Date() });
  for (const path of ['/api/users', '/api/staff', '/api/orders/waiter/approvals']) {
    const body = JSON.stringify((await call('GET', path, { as: 'manager' })).data);
    assert.doesNotMatch(body, /leak-me|"password"|resetPassword/, path);
  }
});

test('a password reset token works once', async () => {
  const crypto = require('crypto');
  const user = await User.create({ name: 'R', email: 'r@test.com', password: 'x' });
  await User.updateOne({ _id: user._id }, {
    resetPasswordToken: crypto.createHash('sha256').update('abc').digest('hex'), resetPasswordExpires: Date.now() + 60000,
  });
  const reset = () => call('POST', '/api/auth/reset-password/abc', { body: { newPassword: 'newsecret' } });
  assert.equal((await reset()).status, 200);
  assert.equal((await login('r@test.com', 'newsecret')).status, 200);
  assert.equal((await reset()).status, 400);
});

test('managers run staff accounts but cannot create or change managers', async () => {
  const create = (as, role, email) => call('POST', '/api/staff', { as, body: { name: 'N', email, password: 'secret123', role } });
  assert.equal((await create('manager', 'admin', 'a@test.com')).status, 403);
  assert.equal((await create('superadmin', 'admin', 'a@test.com')).status, 201);
  assert.equal((await create('manager', 'Wizard', 'w@test.com')).status, 400);
  const chef = await create('manager', 'Head Chef', 'chef@test.com');
  assert.equal(chef.data.user.role, 'kitchen');

  const change = (as, id, body) => call('PUT', `/api/staff/${id}`, { as, body });
  assert.equal((await change('manager', chef.data.user.id, { password: 'changed123' })).status, 200);
  assert.equal((await login('chef@test.com', 'changed123')).status, 200);
  assert.equal((await change('manager', ids.superadmin, { active: false })).status, 403);
  assert.equal((await change('manager', ids.manager, { role: 'superadmin' })).status, 403);
  assert.equal((await call('PUT', `/api/users/${ids.waiter}`, { as: 'manager', body: { role: 'admin' } })).status, 403);
  assert.equal((await call('DELETE', `/api/users/${ids.superadmin}`, { as: 'manager' })).status, 403);
});

test('profile and address belong to the signed-in user and are saved', async () => {
  await call('PUT', '/api/auth/address', { as: 'other', body: { address: 'Bole Road' } });
  await call('PUT', '/api/users/profile', { as: 'other', body: { phone: '0911000000', role: 'manager' } });
  const { user } = (await call('GET', '/api/auth/profile', { as: 'other' })).data;
  assert.deepEqual([user.address, user.phone, user.role], ['Bole Road', '0911000000', 'customer']);
  assert.equal((await call('PUT', '/api/auth/profile', { as: 'other', body: { email: 'manager@test.com' } })).status, 409);
});

test('menu lists send photo links, and editing a dish keeps its photo', async () => {
  const { data } = await call('GET', '/api/menu?category=lunch&style=traditional');
  assert.equal(data.length, 1);
  assert.match(data[0].image, /^\/api\/menu\/[a-f0-9]{24}\/image\?v=\d+$/);

  const photo = await realFetch(base + data[0].image);
  assert.equal(photo.headers.get('content-type'), 'image/png');
  assert.ok((await photo.arrayBuffer()).byteLength > 50);

  const edit = await call('PUT', `/api/menu/${shiro._id}`, { as: 'manager', body: { description: 'Hot', image: base + data[0].image } });
  assert.equal(edit.status, 200);
  assert.equal((await MenuItem.findById(shiro._id)).image, PIXEL);

  assert.equal((await call('GET', '/api/menu')).data.some((dish) => dish.name === 'Kitfo'), false);
  assert.equal((await call('GET', '/api/menu', { as: 'manager' })).data.some((dish) => dish.name === 'Kitfo'), true);
  assert.equal((await call('POST', '/api/menu', { as: 'manager', body: { name: 'X', category: 'Main', price: 1 } })).status, 400);
});

test('orders use menu prices and cannot be self-approved', async () => {
  const placed = await order('customer', { paymentStatus: 'Approved', orderItems: [{ menuItem: shiro._id, quantity: 2, unitPrice: 1 }] });
  assert.equal(placed.status, 201);
  const saved = await Order.findById(placed.data.order._id);
  assert.deepEqual([saved.totalAmount, saved.paymentStatus, String(saved.customer), saved.tableNumber],
    [300, 'Pending', ids.customer, '5']);
  assert.ok(saved.table);

  const stale = await order('customer', { totalAmount: 2 });
  assert.deepEqual([stale.status, stale.data.code, stale.data.totalAmount], [409, 'PRICE_CHANGED', 300]);
  assert.equal((await order('customer', { orderItems: [] })).status, 400);
  assert.equal((await order('customer', { orderItems: [{ menuItem: kitfo._id, quantity: 1 }] })).status, 400);
  assert.equal((await order('customer', { orderItems: [{ menuItem: shiro._id, quantity: -3 }] })).status, 400);
  assert.equal((await order('customer', { table: '99' })).status, 201);
  assert.equal((await order()).status, 401);
});

test('customers see their own order history only', async () => {
  assert.ok((await call('GET', '/api/orders/user', { as: 'customer' })).data.orders.length > 0);
  assert.equal((await call('GET', '/api/orders/user', { as: 'other' })).data.orders.length, 0);
});

test('the full order: customer, waiter, chef, waiter, cashier', async () => {
  const { _id: id } = (await order('customer')).data.order;
  const inKitchen = async () => (await call('GET', '/api/orders/incoming', { as: 'kitchen' })).data.orders.some((o) => o._id === id);
  const listed = async (as, path) => (await call('GET', path, { as })).data.orders.some((o) => o._id === id);

  // Waits for a waiter; the chef can't see or start it, and nobody can pay yet
  assert.equal(await inKitchen(), false);
  assert.equal(await listed('waiter', '/api/orders/waiter/approvals'), true);
  assert.equal((await setStatus('kitchen', id, 'Preparing')).status, 400);
  assert.equal((await collect('waiter', id)).status, 400);
  for (const role of ['kitchen', 'cashier', 'driver', 'customer']) assert.equal((await approve(role, id)).status, 403);

  // Approving the food does not touch the money
  const approved = await approve('waiter', id);
  assert.deepEqual([approved.data.order.status, approved.data.order.paymentStatus], ['Confirmed', 'Pending']);
  assert.equal((await approve('waiter', id)).status, 400);
  assert.equal(await inKitchen(), true);
  assert.equal((await setStatus('waiter', id, 'Served')).status, 400);
  assert.equal((await setStatus('waiter', id, 'Ready')).status, 403);
  assert.equal((await setStatus('kitchen', id, 'Cooking')).data.order.status, 'Preparing');
  assert.equal((await setStatus('kitchen', id, 'Ready')).status, 200);
  assert.equal((await setStatus('waiter', id, 'Served')).data.order.status, 'Served');

  // The money: waiter first, then cashier
  assert.equal((await confirm('cashier', id)).status, 400);
  assert.equal(await listed('cashier', '/api/orders/cashier/pending'), false);
  assert.equal((await collect('cashier', id)).status, 403);
  assert.equal((await collect('waiter', id)).data.order.paymentStatus, 'Paid');
  assert.equal((await collect('waiter', id)).status, 400);
  assert.equal(await listed('cashier', '/api/orders/cashier/pending'), true);
  assert.equal((await confirm('waiter', id)).status, 403);
  assert.equal((await confirm('cashier', id)).data.order.paymentStatus, 'Approved');
  assert.equal((await confirm('cashier', id)).status, 400);

  const receipt = (await call('GET', '/api/orders/cashier/ledger', { as: 'cashier' })).data.receipts.find((r) => r.orderId === id);
  assert.deepEqual([receipt.amount, receipt.cashierName, receipt.waiterName], [300, 'cashier', 'waiter']);
});

test('order lists send photo links, not the photos inside old orders', async () => {
  const id = (await order('customer')).data.order._id;
  await Order.updateOne({ _id: id }, { $set: { 'orderItems.0.image': PIXEL } });
  const web = (await order('customer')).data.order._id;
  await Order.updateOne({ _id: web }, { $set: { 'orderItems.0.image': 'https://x.test/a.jpg' } });
  for (const [as, path] of [['waiter', '/api/orders/waiter/approvals'], ['manager', '/api/admin/orders'], ['customer', '/api/orders/user']]) {
    const { data } = await call('GET', path, { as });
    assert.ok(!JSON.stringify(data).includes('data:image'), path);
    const rows = data.orders || data;
    const line = (orderId) => rows.find((row) => String(row._id) === orderId).orderItems[0];
    assert.match(line(id).image, /^\/api\/menu\/[a-f0-9]{24}\/image/);
    assert.equal(line(web).image, 'https://x.test/a.jpg');
    assert.equal(line(id).quantity, 2);
  }
  assert.equal((await Order.findById(id)).orderItems[0].image, PIXEL); // stored order is untouched
  await Order.deleteMany({ _id: { $in: [id, web] } });
});

test('capital letters in an email do not stop a sign-in', async () => {
  const password = await bcrypt.hash('Secret123!', 4);
  await User.create({ name: 'Capital', email: 'Ayni@Lhem.test', password, role: 'manager' });
  for (const email of ['ayni@lhem.test', 'AYNI@LHEM.TEST', 'Ayni@Lhem.test']) assert.equal((await login(email, 'Secret123!')).status, 200);
  assert.equal((await login('ayni@lhem.test', 'secret123!')).status, 400);
  assert.equal((await login('ayni.lhem@test', 'Secret123!')).status, 400);
  const signup = await call('POST', '/api/auth/register', { body: { name: 'X', email: 'ayni@lhem.test', password: 'Secret123!' } });
  assert.ok(signup.status >= 400);
});

test('the kitchen sees which waiter picked up the food', async () => {
  const { _id: id } = (await order('waiter')).data.order;
  const pickUp = (as) => call('PUT', `/api/orders/${id}/pick-up`, { as });
  assert.equal((await pickUp('waiter')).status, 400);
  await setStatus('kitchen', id, 'Preparing');
  await setStatus('kitchen', id, 'Ready');
  assert.equal((await pickUp('customer')).status, 403);
  assert.equal((await pickUp('kitchen')).status, 403);
  assert.equal((await pickUp('waiter')).status, 200);
  assert.match((await pickUp('waiter')).data.message, /already picked up/);

  const queue = (await call('GET', '/api/orders/incoming', { as: 'kitchen' })).data.orders;
  const seen = queue.find((o) => o._id === id);
  assert.deepEqual([seen.status, seen.pickedUpBy], ['Ready', 'waiter']);
  assert.equal((await setStatus('waiter', id, 'Served')).data.order.pickedUpBy, 'waiter');
});

test('a waiter cannot cancel an order after taking the money', async () => {
  const { _id: id } = (await order('waiter')).data.order;
  await collect('waiter', id);
  assert.equal((await setStatus('waiter', id, 'Cancelled')).status, 403);
  assert.equal((await call('PUT', `/api/orders/${id}/approve`, { as: 'waiter', body: { approved: false } })).status, 400);
});

test('a shortage is reported to the manager and only real money is revenue', async () => {
  const page = async () => (await call('GET', '/api/admin/revenue', { as: 'manager' })).data;
  const audit = async () => (await call('GET', '/api/orders/waiter/audit', { as: 'waiter' })).data.audit;
  const [start, auditStart] = [await page(), await audit()];
  const { _id: id } = (await order('waiter')).data.order;
  await collect('waiter', id);
  assert.equal((await page()).waiting, start.waiting + 300);

  assert.equal((await confirm('cashier', id, { receivedAmount: 301 })).status, 400);
  assert.equal((await confirm('cashier', id, { receivedAmount: 'x' })).status, 400);
  assert.equal((await confirm('cashier', id, { receivedAmount: 200, note: '100 missing' })).data.reported, true);

  const end = await page();
  assert.deepEqual([end.total - start.total, end.today - start.today, end.missing - start.missing], [200, 200, 100]);
  const report = end.reports.find((r) => r.order === id);
  assert.deepEqual([report.expected, report.received, report.waiterName, report.note, report.status],
    [300, 200, 'waiter', '100 missing', 'Open']);
  assert.equal(end.waiters.find((w) => w.name === 'waiter').missing, 100);

  const auditEnd = await audit();
  assert.deepEqual([auditEnd.collected - auditStart.collected, auditEnd.missing - auditStart.missing], [300, 100]);

  assert.equal((await call('GET', '/api/admin/reports/open-count', { as: 'manager' })).data.count, 1);
  await call('PUT', `/api/admin/reports/${report._id}`, { as: 'manager', body: { status: 'Resolved' } });
  assert.equal((await call('GET', '/api/admin/reports/open-count', { as: 'manager' })).data.count, 0);
  assert.equal((await call('GET', '/api/admin/revenue', { as: 'cashier' })).status, 403);
});

test('the waiter is told about their own missing money', async () => {
  const reports = async () => (await call('GET', '/api/orders/waiter/reports', { as: 'waiter' })).data;
  const start = await reports();
  const { _id: id } = (await order('waiter')).data.order;
  await collect('waiter', id);
  await confirm('cashier', id, { receivedAmount: 249.9, note: 'Please check' });

  const told = await reports();
  assert.deepEqual([told.unseen - start.unseen, Math.round((told.missing - start.missing) * 100)], [1, 5010]);
  const [report] = told.reports;
  assert.deepEqual([report.orderId, report.expected, report.received, report.missing, report.note, report.cashierName, report.seen],
    [id, 300, 249.9, 50.1, 'Please check', 'cashier', false]);

  assert.equal((await call('PUT', '/api/orders/waiter/reports/seen', { as: 'waiter' })).status, 200);
  assert.equal((await reports()).unseen, 0);

  // Settled by the manager: still listed, no longer counted as missing
  await call('PUT', `/api/admin/reports/${report._id}`, { as: 'manager', body: { status: 'Resolved' } });
  const settled = await reports();
  assert.deepEqual([settled.missing, settled.reports[0].status], [start.missing, 'Resolved']);

  // Paid in full: no report
  const { _id: full } = (await order('waiter')).data.order;
  await collect('waiter', full);
  await confirm('cashier', full);
  assert.equal((await reports()).reports.length, told.reports.length);

  for (const as of ['customer', 'cashier', 'kitchen']) {
    assert.equal((await call('GET', '/api/orders/waiter/reports', { as })).status, 403);
  }
});

test('food served but never paid for shows up for the manager', async () => {
  const { _id: id } = (await order('waiter')).data.order;
  const unpaid = async () => (await call('GET', '/api/admin/revenue', { as: 'manager' })).data.unpaid;
  const start = await unpaid();
  await setStatus('kitchen', id, 'Ready');
  await setStatus('waiter', id, 'Served');
  assert.equal(await unpaid(), start + 300);
});

test("the day starts at midnight in Ethiopia", () => {
  const { startOfToday } = require('../utils/money');
  assert.equal(startOfToday(Date.parse('2026-12-31T20:59:00Z')).toISOString(), '2026-12-30T21:00:00.000Z');
  assert.equal(startOfToday(Date.parse('2026-12-31T21:01:00Z')).toISOString(), '2026-12-31T21:00:00.000Z');
});

test('delivery: only people the admin approved can order it', async () => {
  const deliver = (as) => order(as, { serviceType: 'delivery', deliveryAddress: { street: 'Piazza', latitude: 7.0499, longitude: 38.4756 } });
  const allow = (as, value) => call('PUT', `/api/users/${ids.customer}`, { as, body: { deliveryApproved: value } });

  const refused = await deliver('customer');
  assert.equal(refused.status, 403);
  assert.equal(refused.data.code, 'DELIVERY_NOT_APPROVED');
  assert.equal((await deliver('waiter')).status, 403);
  assert.equal((await order('customer')).status, 201); // Dine-in still works

  // Customers and other staff cannot approve anyone
  assert.equal((await allow('customer', true)).status, 403);
  assert.equal((await allow('cashier', true)).status, 403);
  await call('PUT', '/api/auth/profile', { as: 'customer', body: { deliveryApproved: true } });
  assert.equal((await deliver('customer')).status, 403);

  // The customer hears about the approval straight away
  const socket = connect(base, { auth: { token: tokens.customer }, transports: ['websocket'] });
  await new Promise((resolve) => socket.on('connect', resolve));
  const heard = new Promise((resolve) => socket.on('delivery_access_updated', resolve));
  assert.equal((await allow('manager', true)).status, 200);
  assert.deepEqual(await heard, { approved: true });
  socket.disconnect();

  assert.equal((await call('GET', '/api/auth/profile', { as: 'customer' })).data.user.deliveryApproved, true);
  const placed = await deliver('customer');
  assert.equal(placed.status, 201);
  assert.equal(placed.data.order.deliveryAddress.city, 'Hawassa');
  assert.equal(placed.data.order.deliveryAddress.latitude, 7.0499);

  await allow('manager', false);
  assert.equal((await deliver('customer')).status, 403);
});

test('delivery: only a driver can carry it, and it needs an address', async () => {
  await User.updateOne({ _id: ids.customer }, { deliveryApproved: true });
  assert.equal((await order('customer', { serviceType: 'delivery' })).status, 400);
  const { _id: id } = (await order('customer', { serviceType: 'delivery', deliveryAddress: { street: 'ASTU' } })).data.order;
  await approve('waiter', id);
  await setStatus('kitchen', id, 'Ready');
  assert.ok((await call('GET', '/api/orders', { as: 'driver' })).data.orders.some((o) => o._id === id));
  assert.equal((await setStatus('driver', id, 'Delivered')).status, 400);
  assert.equal((await setStatus('driver', id, 'On the Way')).data.order.status, 'Out for Delivery');
  assert.equal((await setStatus('driver', id, 'Delivered')).data.order.status, 'Served');
});

test("a waiter's own order goes straight to the kitchen", async () => {
  const { data } = await order('waiter', { tableNumber: '5', customerName: 'Abel' });
  const { orders } = (await call('GET', '/api/orders/incoming', { as: 'kitchen' })).data;
  assert.ok(orders.some((o) => o._id === data.order._id));
  assert.deepEqual([data.order.customer, data.order.customerName, data.order.paymentStatus], [null, 'Abel', 'Pending']);
});

test('cancelling works and removes the order from revenue', async () => {
  const revenue = async () => (await call('GET', '/api/admin/metrics', { as: 'manager' })).data.cashierRevenue;
  const start = await revenue();
  const { _id: id } = (await order('waiter')).data.order;
  await collect('waiter', id);
  assert.equal(await revenue(), start);
  await confirm('cashier', id);
  assert.equal(await revenue(), start + 300);
  assert.equal((await setStatus('manager', id, 'Cancelled')).data.order.status, 'Cancelled');
  assert.equal(await revenue(), start);
});

test('Chapa charges the order total and only accepts a matching payment', async () => {
  const { _id: id } = (await order('customer')).data.order;
  let sent;
  let paid = '1';
  globalThis.fetch = async (url, options) => {
    if (options?.method === 'POST') {
      sent = JSON.parse(options.body);
      return { ok: true, json: async () => ({ status: 'success', data: { checkout_url: 'https://chapa' } }) };
    }
    return { ok: true, json: async () => ({ data: { status: 'success', currency: 'ETB', amount: paid } }) };
  };
  try {
    const start = (as) => call('POST', '/api/payments/chapa/initiate', { as, body: { orderId: id, amount: 1 } });
    assert.equal((await start('other')).status, 404);
    const { tx_ref } = (await start('customer')).data;
    assert.equal(sent.amount, '300');
    const callback = () => call('GET', `/api/payments/chapa/callback?trx_ref=${tx_ref}`);
    assert.equal((await callback()).data.success, false);
    paid = '300';
    assert.equal((await callback()).data.paymentStatus, 'Paid');
  } finally { globalThis.fetch = realFetch; }
});

test('reviews and support messages are tied to the signed-in user', async () => {
  assert.equal((await call('POST', '/api/reviews', { as: 'customer', body: { menuItemId: shiro._id, rating: 9 } })).status, 400);
  assert.equal((await call('POST', '/api/reviews', { as: 'customer', body: { menuItemId: shiro._id, rating: 4, userId: ids.manager } })).status, 201);
  assert.equal((await call('GET', '/api/reviews/my-reviews', { as: 'customer' })).data.reviews.length, 1);
  const publicList = (await call('GET', `/api/reviews?itemId=${shiro._id}`)).data;
  assert.equal(publicList.length, 1);
  assert.equal(publicList[0].user.email, undefined);
  assert.equal((await call('GET', `/api/reviews?itemId=${kitfo._id}`)).data.length, 0);

  await call('POST', '/api/support', { as: 'customer', body: { message: 'Hello', email: 'other@test.com' } });
  assert.equal((await call('GET', '/api/support/my-tickets', { as: 'customer' })).data.tickets.length, 1);
  assert.equal((await call('GET', '/api/support/my-tickets', { as: 'other' })).data.tickets.length, 0);
});

test('managers can add tables', async () => {
  assert.equal((await call('POST', '/api/tables', { as: 'manager', body: { tableNumber: 6, capacity: 2 } })).status, 201);
  assert.equal((await call('POST', '/api/tables', { as: 'manager', body: { tableNumber: 6, capacity: 2 } })).status, 409);
});

test('scanning a table calls a waiter, and the admin after 3 minutes', async () => {
  // The secret code is only for managers
  assert.equal((await call('GET', '/api/tables/codes', { as: 'waiter' })).status, 403);
  assert.equal((await call('GET', '/api/tables')).data.tables[0].code, undefined);
  const table = (await call('GET', '/api/tables/codes', { as: 'manager' })).data.tables.find((t) => t.tableNumber === 5);
  assert.equal((await call('GET', '/api/tables/codes', { as: 'manager' })).data.tables.find((t) => t.tableNumber === 5).code, table.code);
  const scan = { table: '5', code: table.code };
  const waiting = async (as) => (await call('GET', '/api/calls', { as })).data.calls;

  for (const body of [{ table: '5' }, { table: '5', code: 'wrong' }, { table: '5', code: { $ne: null } }, { table: '6', code: table.code }]) {
    assert.equal((await call('POST', '/api/calls', { body })).status, 404);
  }
  // Several phones at one table make one call
  const scans = await Promise.all([1, 2, 3].map(() => call('POST', '/api/calls', { body: scan })));
  const { id } = scans[0].data.call;
  assert.ok(scans.every((s) => s.data.call.id === id));
  assert.equal((await call('GET', '/api/calls')).status, 401);
  assert.equal((await call('GET', '/api/calls', { as: 'customer' })).status, 403);
  assert.deepEqual((await waiting('waiter')).map((c) => [c.tableNumber, c.late]), [[5, false]]);

  await WaiterCall.collection.updateOne({ tableNumber: 5 }, { $set: { createdAt: new Date(Date.now() - 179000) } });
  assert.equal((await waiting('manager'))[0].late, false);
  await WaiterCall.collection.updateOne({ tableNumber: 5 }, { $set: { createdAt: new Date(Date.now() - 180000) } });
  assert.equal((await waiting('manager'))[0].late, true);

  // Only the first person gets the table, and the customer sees who
  assert.equal((await call('PUT', `/api/calls/${id}/accept`, { as: 'customer' })).status, 403);
  const answers = await Promise.all(['waiter', 'manager'].map((as) => call('PUT', `/api/calls/${id}/accept`, { as })));
  assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409]);
  const answered = (await call('GET', `/api/calls/${id}`)).data.call;
  assert.equal(answered.status, 'Accepted');
  assert.ok(['waiter', 'manager'].includes(answered.answeredByName));
  assert.equal((await waiting('waiter')).length, 0);
  assert.equal((await call('POST', '/api/calls', { body: scan })).data.call.id, id);

  // Later the table can call again, and change its mind
  await WaiterCall.collection.updateOne({ tableNumber: 5 }, { $set: { closedAt: new Date(Date.now() - 61000) } });
  const again = await call('POST', '/api/calls', { body: scan });
  assert.equal(again.status, 201);
  assert.equal((await call('PUT', `/api/calls/${again.data.call.id}/cancel`, { body: { table: '5', code: 'wrong' } })).status, 404);
  assert.equal((await call('PUT', `/api/calls/${again.data.call.id}/cancel`, { body: scan })).data.call.status, 'Cancelled');
  assert.equal((await call('PUT', `/api/calls/${again.data.call.id}/accept`, { as: 'waiter' })).status, 409);
});

test('a table call alerts the waiters\' locked phones', async () => {
  const phone = (name) => `ExponentPushToken[${name}]`;
  const register = (as, pushToken, method = 'PUT') => call(method, '/api/calls/phone', { as, body: { pushToken } });
  const saved = async (role) => [...((await User.findById(ids[role]).select('+pushTokens')).pushTokens || [])];
  const second = await User.create({ name: 'Second', email: 'second@test.com', password: 'x', role: 'waiter', active: false, pushTokens: [phone('left')] });

  assert.equal((await register('customer', phone('a'))).status, 403);
  assert.equal((await register('waiter', 'https://example.com')).status, 400);
  for (const name of ['a', 'a', 'gone']) assert.equal((await register('waiter', phone(name))).status, 200);
  assert.deepEqual(await saved('waiter'), [phone('a'), phone('gone')]);
  const staff = (await call('GET', '/api/staff', { as: 'manager' })).data;
  assert.ok(!JSON.stringify(staff).includes('PushToken'));

  const { code } = await Table.findOne({ tableNumber: 5 }).select('+code');
  const scan = async () => {
    await WaiterCall.deleteMany({});
    return call('POST', '/api/calls', { body: { table: '5', code } });
  };
  const original = globalThis.fetch;
  try {
    let arrived;
    const sent = new Promise((resolve) => { arrived = resolve; });
    globalThis.fetch = async (url, options) => {
      arrived({ url, messages: JSON.parse(options.body) });
      return Response.json({ data: [{ status: 'ok', id: '1' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }] });
    };
    assert.equal((await scan()).status, 201);
    const { url, messages } = await sent;
    assert.equal(url, 'https://exp.host/--/api/v2/push/send');
    assert.deepEqual(messages.map((m) => m.to), [phone('a'), phone('gone')]); // Not the deactivated waiter
    assert.equal(messages[0].title, 'Table 5 is calling');
    assert.equal(messages[0].priority, 'high');
    // A phone that removed the app is forgotten
    for (let i = 0; i < 50 && (await saved('waiter')).length > 1; i++) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(await saved('waiter'), [phone('a')]);

    // The customer's call works even when the alert service is down
    globalThis.fetch = async () => { throw new Error('down'); };
    assert.equal((await scan()).status, 201);
  } finally {
    globalThis.fetch = original;
  }
  await register('waiter', phone('a'), 'DELETE');
  assert.deepEqual(await saved('waiter'), []);
  await User.deleteOne({ _id: second._id });
  await WaiterCall.deleteMany({});
});

test('live updates reach staff and the right customer only', async () => {
  const open = (token) => new Promise((resolve) => {
    const socket = connect(base, { auth: { token }, transports: ['websocket'], reconnection: false });
    socket.events = [];
    socket.onAny((event) => socket.events.push(event));
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', () => resolve(null));
  });
  assert.equal(await open('sample-jwt-token-xyz'), null);
  const [mine, other, kitchen] = await Promise.all([open(tokens.customer), open(tokens.other), open(tokens.kitchen)]);
  const { _id: id } = (await order('customer')).data.order;
  await approve('waiter', id);
  await setStatus('kitchen', id, 'Ready');
  await setStatus('waiter', id, 'Served');
  await collect('waiter', id);
  await new Promise((resolve) => setTimeout(resolve, 200));
  for (const socket of [mine, other, kitchen]) socket.close();
  assert.deepEqual(mine.events, ['order_status_updated', 'order_status_updated', 'order_status_updated', 'order_payment_updated']);
  assert.deepEqual(other.events, []);
  assert.ok(kitchen.events.includes('new_kitchen_order'));
  assert.ok(kitchen.events.includes('food_ready')); // same staff channel the waiter listens on
});
