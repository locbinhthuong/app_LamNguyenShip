require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const http = require('http');
const { Server } = require('socket.io');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/authRoutes');
const orderRoutes = require('./routes/orderRoutes');
const driverRoutes = require('./routes/driverRoutes');
const revenueRoutes = require('./routes/revenueRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const announcementRoutes = require('./routes/announcementRoutes');
const debtRoutes = require('./routes/debtRoutes');
const walletRoutes = require('./routes/walletRoutes');
const userRoutes = require('./routes/userRoutes');
const staffRoutes = require('./routes/staffRoutes');
const configRoutes = require('./routes/configRoutes');
const mapRoutes = require('./routes/mapRoutes');
const { setupSocket } = require('./sockets/index');

const app = express();
app.set('trust proxy', 1); // Bắt buộc khi chạy sau Nginx Reverse Proxy
const server = http.createServer(app);

// ==================== CORS ====================
const corsOptions = {
  origin: (origin, callback) => {
    const allowedOrigins = [
      process.env.DRIVER_APP_URL,
      process.env.ADMIN_APP_URL,
      process.env.CLIENT_URL,
      'https://admin.aloshipp.com',
      'https://aloshipp.com',
      'https://driver.aloshipp.com',
      'http://localhost:5173',
      'http://localhost:5174',
      'http://localhost:5175',
      'http://localhost:5176',
      'http://localhost:5177',
    ].filter(Boolean);

    if (!origin) {
      return callback(null, true);
    }
    if (allowedOrigins.includes(origin) || origin.includes('localhost')) {
      return callback(null, true);
    }
    try {
      const host = new URL(origin).hostname;
      if (host.endsWith('.vercel.app') || host.endsWith('.aloshipp.com') || host === 'aloshipp.com') {
        return callback(null, true);
      }
    } catch (_) {
      /* ignore */
    }
    // Chấp nhận tất cả để tránh lỗi CORS Preflight
    return callback(null, true);
  },
  credentials: true
};

app.use(cors(corsOptions));
// Thêm Options explicitly cho Preflight (Sửa lỗi CORS triệt để)
app.options('*', cors(corsOptions));

// ==================== SECURITY & RATE LIMITING ====================
// Thiết lập trust proxy để lấy chuẩn IP đằng sau Nginx/Cloudflare
app.set('trust proxy', 1);

app.use(helmet({ 
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Đã gỡ bỏ rate limit toàn cục để không ảnh hưởng đăng nhập

// ==================== BODY PARSER ====================
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ==================== REQUEST LOGGING ====================
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

// ==================== SOCKET.IO ====================
const io = new Server(server, {
  cors: corsOptions,
  pingTimeout: 60000,
  pingInterval: 25000
});
setupSocket(io);

// Attach io to req
app.use((req, res, next) => {
  req.io = io;
  next();
});

// ==================== PUBLIC ENDPOINTS (trước routes) ====================

// Root
app.get('/', (req, res) => {
  res.json({
    message: 'AloShipp API Server',
    version: '1.0.0',
    docs: '/api/health'
  });
});

// Health check
app.get('/api/health', async (req, res) => {
  const mongoStatus = mongoose.connection.readyState === 1 ? 'Connected' : 'Disconnected';
  res.json({
    success: true,
    message: 'AloShipp API đang hoạt động',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    mongodb: mongoStatus
  });
});

// Keep-alive endpoint — gọi mỗi 10 phút để Render không bị sleep
// Response nhanh nhất, không query DB
app.get('/api/ping', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, timestamp: Date.now() });
});


const financeRoutes = require('./routes/financeRoutes');
const alofoodRoutes = require('./routes/alofoodRoutes');

// ==================== ROUTES ====================
app.use('/api/auth', authRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/drivers', driverRoutes);
app.use('/api/revenue', revenueRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/debts', debtRoutes);
app.use('/api/payos', require('./routes/payosRoutes'));
app.use('/api/wallets', walletRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/users', userRoutes);
app.use('/api/staffs', staffRoutes);
app.use('/api/config', configRoutes);
app.use('/api/vouchers', require('./routes/voucherRoutes'));
app.use('/api/maps', mapRoutes);
app.use('/api/alofood', alofoodRoutes);
app.use('/api/merchant', require('./routes/shopRoutes'));
app.use('/api/saved-places', require('./routes/savedPlaceRoutes'));
app.use('/api/schedules', require('./routes/scheduleRoutes'));

// Phục vụ các File tĩnh từ thư mục /uploads
const path = require('path');
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/api/uploads', express.static(path.join(__dirname, 'uploads')));

// ==================== ERROR HANDLING ====================
app.use((err, req, res, next) => {
  console.error('Error:', err);
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({
      success: false,
      message: 'CORS không cho phép truy cập từ origin này'
    });
  }
  res.status(500).json({
    success: false,
    message: err.message || 'Lỗi server nội bộ'
  });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route không tồn tại'
  });
});

// ==================== MONGOOSE ====================
mongoose.set('strictQuery', false);

// ==================== START SERVER ====================
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  console.error('❌ MONGO_URI chưa được cấu hình trong file .env');
  console.log('Vui lòng cập nhật MONGO_URI trong backend/.env');
  console.log('Hướng dẫn: https://www.mongodb.com/atlas');
  process.exit(1);
}

const connectDB = async () => {
  try {
    console.log('Đang thử kết nối MongoDB local...');
    await mongoose.connect(MONGO_URI, {
      serverSelectionTimeoutMS: 2000 // Timeout sau 2s
    });
    console.log('✅ Kết nối MongoDB thành công!');
  } catch (error) {
    if (MONGO_URI.includes('localhost') || MONGO_URI.includes('127.0.0.1')) {
      console.log('⚠️ Không thể kết nối MongoDB local. Đang khởi chạy MongoDB In-Memory (lần đầu có thể mất chút thời gian tải xuống)...');
      try {
        const { MongoMemoryServer } = require('mongodb-memory-server');
        const mongoServer = await MongoMemoryServer.create();
        const memoryUri = mongoServer.getUri();
        await mongoose.connect(memoryUri);
        console.log('✅ Kết nối MongoDB In-Memory thành công tại:', memoryUri);
        console.log('⚠️ Lưu ý: Dữ liệu trong in-memory database sẽ bị mất khi khởi động lại server.');
      } catch (memError) {
        console.error('❌ Lỗi khi khởi tạo MongoDB In-Memory:', memError);
        process.exit(1);
      }
    } else {
      console.error('❌ Lỗi kết nối MongoDB:', error);
      process.exit(1);
    }
  }

  // Seed default admin user
  try {
    const Admin = require('./models/Admin');
    const bcrypt = require('bcryptjs');
    const adminCount = await Admin.countDocuments();
    if (adminCount === 0) {
      console.log('Tạo tài khoản Admin mặc định...');
      const hashedPassword = await bcrypt.hash('123456', 10);
      const newAdmin = new Admin({
        name: 'Admin',
        phone: '0123456789',
        password: hashedPassword,
        role: 'admin',
        status: 'active'
      });
      await newAdmin.save();
      console.log('✅ Tài khoản Admin mặc định đã được tạo: SĐT: 0123456789 | Mật khẩu: 123456');
    }
  } catch (seedErr) {
    console.error('Lỗi khi tạo tài khoản Admin mặc định:', seedErr);
  }

  // Tự động đồng bộ tài khoản cũ đã có trước đây thành VERIFIED (tránh bị khoá oan)
  try {
    const User = require('./models/User');
    const migrated = await User.updateMany(
      { verificationStatus: { $in: [null, undefined, '', 'UNVERIFIED'] } },
      { $set: { verificationStatus: 'VERIFIED' } }
    );
    if (migrated.modifiedCount > 0) {
      console.log(`✅ Đã tự động kích hoạt VERIFIED cho ${migrated.modifiedCount} tài khoản khách hàng cũ.`);
    }
  } catch (migErr) {
    console.error('Lỗi khi auto-migrate verificationStatus:', migErr);
  }
};

connectDB()
  .then(() => {

    server.listen(PORT, '0.0.0.0', () => {
      console.log(`
╔══════════════════════════════════════════════════════╗
║                                                      ║
║   🚀 AloShipp Backend - PRODUCTION             ║
║                                                      ║
║   ✅ Server:        http://0.0.0.0:${PORT}             ║
║   ✅ API Health:    http://localhost:${PORT}/api/health ║
║   ✅ WebSocket:     Enabled                          ║
║   ✅ MongoDB:       Connected                        ║
║   ✅ Environment:   ${(process.env.NODE_ENV || 'development').padEnd(20)}   ║
║                                                      ║
║   📱 Driver App:    http://localhost:5173           ║
║   ⚙️  Admin App:    http://localhost:5174           ║
║                                                      ║
╚══════════════════════════════════════════════════════╝
      `);
      
      require('./utils/customerOrderNotifications').startCustomerNotifications(io);
      require('./utils/voucherCredits').startVoucherCredits();
      require('./utils/membership').startMembership();
      require('./utils/customerPush').startCustomerPush();
      require('./utils/announcementLifecycle').startAnnouncementCleanup(io);
      require('./utils/deliveryProofCleanup').startDeliveryProofCleanup();
      require('./utils/rainProofCleanup').startRainProofCleanup();

      // Start the reconciliation cron job
      const { reconcilePayOS } = require('./scripts/reconcile_payos');
      // Run immediately 1 minute after server starts, then every 5 minutes
      setTimeout(() => {
        reconcilePayOS();
        setInterval(reconcilePayOS, 5 * 60 * 1000);
      }, 60 * 1000);

      // ==================== CRON: HẸN GIỜ LÊN ĐƠN ====================
      const Order = require('./models/Order');
      const { emitNewOrder } = require('./sockets/index');
      const { autoAssignOrBroadcastOrder } = require('./controllers/orderController');
      setInterval(async () => {
        try {
          const now = new Date();
          // Tìm các đơn đang lưu nháp (DRAFT) có giờ hẹn <= hiện tại
          const ordersToPublish = await Order.find({
            status: 'DRAFT',
            scheduledPublishAt: { $lte: now, $ne: null }
          });

          if (ordersToPublish.length > 0) {
            for (const order of ordersToPublish) {
              order.status = 'PENDING';
              order.scheduledPublishAt = null; // Đã chạy xong thì xóa lịch
              await order.save();
              
              // Emit cho tài xế
              const payload = typeof order.toObject === 'function' ? order.toObject({ virtuals: true }) : order;
              if (order.autoAssignNearest) {
                await autoAssignOrBroadcastOrder(io, payload, [], false);
              } else {
                emitNewOrder(io, payload, false);
              }
              console.log(`[Cron] Tự động treo đơn hẹn giờ thành công: ${order._id}`);
            }
          }
        } catch (error) {
          console.error('[Cron] Lỗi hẹn giờ lên đơn:', error);
        }
      }, 60 * 1000); // 1 phút quét 1 lần

      // ==================== CRON: QUÉT TÀI XẾ TREO APP ====================
      const { checkIdleDrivers } = require('./utils/idleDriverMonitor');
      checkIdleDrivers(io); // Chạy ngay lúc khởi động để dọn sạch trạng thái cũ
      setInterval(() => {
        checkIdleDrivers(io);
      }, 20 * 1000); // 20 giây quét 1 lần

      // ==================== CRON: RESET CẤP HẠNG TUẦN TÀI XẾ (00:00 THỨ HAI VN) ====================
      const { checkAndResetAllDriversWeekly } = require('./utils/weekHelper');
      checkAndResetAllDriversWeekly(io); // Quét ngay lúc khởi động server
      setInterval(() => {
        checkAndResetAllDriversWeekly(io);
      }, 5 * 60 * 1000); // 5 phút kiểm tra 1 lần

      // ==================== CRON: GIÁM SÁT THỜI GIAN ĐI ĐƠN (15P LẤY HÀNG / 35P GIAO HÀNG) ====================
      const { checkOrderTimeouts } = require('./utils/orderTimeMonitor');
      setInterval(() => {
        checkOrderTimeouts(io);
      }, 20 * 1000); // 20 giây quét 1 lần

    });
  })
  .catch((error) => {
    console.error('❌ Lỗi kết nối MongoDB:', error);
    process.exit(1);
  });

// ==================== GRACEFUL SHUTDOWN ====================
const gracefulShutdown = (signal) => {
  console.log(`\n${signal} received. Shutting down gracefully...`);
  server.close(() => {
    mongoose.connection.close(false).then(() => {
      console.log('✅ Server và Database đã đóng an toàn.');
      process.exit(0);
    }).catch((err) => {
      console.error('❌ Lỗi khi đóng Database:', err);
      process.exit(1);
    });
  });
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = app;

