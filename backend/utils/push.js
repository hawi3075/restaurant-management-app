const User = require('../models/User');

// Alerts that reach a locked phone. Expo passes them on to Google or Apple.
const EXPO = 'https://exp.host/--/api/v2/push';
const RECEIPTS_AFTER = 15 * 60 * 1000; // The time Expo recommends

const isPushToken = (token) => typeof token === 'string' && /^Expo(nent)?PushToken\[[\w-]{1,100}\]$/.test(token);

const ask = async (path, body) => {
  const response = await fetch(`${EXPO}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.data) throw new Error(result.errors?.[0]?.message || `Expo answered ${response.status}`);
  return result.data;
};

// `answers` is a list of [token, answer]. Forgets phones that removed the app.
const handleProblems = async (answers) => {
  for (const [token, answer] of answers) {
    if (answer?.status !== 'error') continue;
    if (answer.details?.error === 'DeviceNotRegistered') {
      await User.updateMany({ pushTokens: token }, { $pull: { pushTokens: token } });
    } else {
      console.error('Phone alert was not delivered:', answer.details?.error || answer.message);
    }
  }
};

const checkReceipts = async (sent) => {
  const receipts = await ask('getReceipts', { ids: sent.map(([, id]) => id) });
  await handleProblems(sent.map(([token, id]) => [token, receipts[id]]));
};

const sendToWaiters = async (message) => {
  const waiters = await User.find({ role: /^waiter$/i, active: { $ne: false }, 'pushTokens.0': { $exists: true } }).select('pushTokens');
  const tokens = [...new Set(waiters.flatMap((waiter) => waiter.pushTokens))];
  for (let i = 0; i < tokens.length; i += 100) { // Expo takes 100 at a time
    const group = tokens.slice(i, i + 100);
    const tickets = await ask('send', group.map((to) => ({ to, ...message })));
    await handleProblems(group.map((token, index) => [token, tickets[index]]));
    const sent = group.map((token, index) => [token, tickets[index]?.id]).filter(([, id]) => id);
    if (sent.length) {
      setTimeout(() => checkReceipts(sent).catch((error) => console.error('Phone alert check failed:', error.message)), RECEIPTS_AFTER).unref();
    }
  }
};

// Never makes the customer wait, and never makes their call fail
const alertWaiters = (call) => sendToWaiters({
  title: `Table ${call.tableNumber} is calling`,
  body: `ጠረጴዛ ${call.tableNumber} እየጠራ ነው\nMinjaalli ${call.tableNumber} waamaa jira`,
  sound: 'default',
  priority: 'high', // Wakes a sleeping phone
  channelId: 'waiter-calls', // Created by the app in frontend/src/utils/push.js
  ttl: 300, // Later than this it is no longer useful
}).catch((error) => console.error('Phone alert failed:', error.message));

module.exports = { isPushToken, alertWaiters };
