// backend/server.js
const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');

dotenv.config({ path: require('path').join(__dirname, '.env') });

const { setupRealtime } = require('./utils/realtime');

const app = express();
app.set('trust proxy', 1); // Render terminates HTTPS in front of the app
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"]
  }
});

// Middleware - Enable CORS globally with full method support
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-user-email']
}));

// Dish photos are uploaded as base64 text, so the limit is higher than usual
app.use(express.json({ limit: '10mb' }));
app.use((req, res, next) => {
  if (!req.body || typeof req.body !== 'object') req.body = {};
  next();
});

// Import Routes
const authRoutes = require('./routes/authRoutes');
const menuRoutes = require('./routes/menuRoutes');
const orderRoutes = require('./routes/orderRoutes');
const staffRoutes = require('./routes/staffRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const supportRoutes = require('./routes/supportRoutes');
const userRoutes = require('./routes/userRoutes');
const adminRoutes = require('./routes/adminRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const tableRoutes = require('./routes/tableRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const callRoutes = require('./routes/callRoutes');

// Mount Routes
app.use('/api/auth', authRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/calls', callRoutes);

// Real-time updates (see utils/realtime.js for who receives what)
setupRealtime(io);

// Make io available to routes via app locals
app.set('io', io);

// Test Route
app.get('/', (req, res) => {
  res.send('Lhem Caffe and Restaurant Backend API is running...');
});

// Shows whether the server can reach the database
app.get('/api/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({ server: 'running', database: connected ? 'connected' : 'not connected' });
});

app.use('/api', (req, res) => res.status(404).json({ success: false, message: 'Not found.' }));

// Every error ends up here, so clients always get JSON
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ success: false, message: error.message });
  }
  if (error.code === 11000) return res.status(409).json({ success: false, message: 'That already exists.' });
  if (error.status && error.status < 500) return res.status(error.status).json({ success: false, message: error.message });
  console.error(`${req.method} ${req.path} failed:`, error);
  return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
});

const connectDatabase = () =>
  mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/restaurant_db')
    .then(() => console.log('MongoDB Connected Successfully'))
    .catch((err) => console.error('MongoDB connection error:', err));

const PORT = process.env.PORT || 5000;
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Another backend instance is already running.`);
    process.exit(1);
  }

  throw error;
});

// Tests start the server themselves. Web hosting (cPanel) loads this file instead of running it, so it must start there too
if (!process.env.NODE_TEST_CONTEXT) {
  connectDatabase();
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = { app, server };
