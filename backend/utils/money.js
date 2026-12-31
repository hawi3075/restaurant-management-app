// Ethiopia is UTC+3 all year. The live server runs in UTC, so using its own
// midnight would put late-night sales on the wrong day.
const ETHIOPIA_OFFSET = 3 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

const startOfToday = (now = Date.now()) =>
  new Date(Math.floor((now + ETHIOPIA_OFFSET) / DAY) * DAY - ETHIOPIA_OFFSET);

const round = (value) => Math.round(value * 100) / 100;

// What the cashier actually received, which can be less than the order total
const receivedAmount = (order) =>
  (order.cashierReceipt?.acceptedAt ? order.cashierReceipt.amount : order.totalAmount) || 0;

const sum = (orders, amount) => round(orders.reduce((total, order) => total + amount(order), 0));

// Money figures for a list of one waiter's (or everyone's) orders
const summarize = (orders) => {
  const collected = orders.filter((order) => ['Paid', 'Approved'].includes(order.paymentStatus));
  const confirmed = collected.filter((order) => order.paymentStatus === 'Approved');
  const waiting = collected.filter((order) => order.paymentStatus === 'Paid');
  const unpaid = orders.filter((order) => order.paymentStatus === 'Pending' && order.status === 'Served');
  const total = (order) => order.totalAmount;
  return {
    orders: collected.length,
    collected: sum(collected, total),
    confirmed: sum(confirmed, receivedAmount),
    waiting: sum(waiting, total),
    missing: sum(confirmed, (order) => order.totalAmount - receivedAmount(order)),
    unpaid: sum(unpaid, total),
  };
};

module.exports = { startOfToday, receivedAmount, summarize, sum, round };
