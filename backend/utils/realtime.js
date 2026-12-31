const { userFromToken, STAFF } = require('../middleware/auth');

// Staff share one room. Each customer only hears about their own orders.
const setupRealtime = (io) => {
  io.use(async (socket, next) => {
    try {
      const user = await userFromToken(socket.handshake.auth?.token);
      if (!user) return next(new Error('unauthorized'));
      socket.join(STAFF.includes(user.role) ? 'staff' : `user:${user.id}`);
      next();
    } catch (error) {
      next(error);
    }
  });
};

const emitToStaff = (req, event, payload) => req.app.get('io')?.to('staff').emit(event, payload);

const emitToUser = (req, userId, event, payload) => req.app.get('io')?.to(`user:${userId}`).emit(event, payload);

const emitOrder = (req, event, order) => {
  const io = req.app.get('io');
  if (!io) return;
  const summary = { id: order._id, status: order.status, paymentStatus: order.paymentStatus };
  io.to('staff').emit(event, { ...summary, order });
  const customerId = order.customer?._id || order.customer;
  if (customerId) io.to(`user:${customerId}`).emit(event, summary);
};

module.exports = { setupRealtime, emitToStaff, emitToUser, emitOrder };
