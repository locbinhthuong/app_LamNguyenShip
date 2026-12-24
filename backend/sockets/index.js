const jwt = require('jsonwebtoken');
const { sendMultipleNotifications, sendNotification } = require('../utils/notification');

const setupSocket = (io) => {
  // Middleware: Authenticate socket connections
  io.use(async (socket, next) => {
    const token = socket.handshake.auth.token;

    if (!token) {
      return next(new Error('Không có token'));
    }

    if (token === 'BAKERY_APP_GUEST') {
      const bakeryOrderId = socket.handshake.query.bakeryOrderId;
      socket.user = { role: 'bakery_guest', bakeryOrderId };
      return next();
    }

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      
      // Kiểm tra Single Session cho Driver
      if (decoded.role === 'driver') {
        const Driver = require('../models/Driver');
        const driver = await Driver.findById(decoded.id);
        if (driver && driver.sessionToken && driver.sessionToken !== token) {
          return next(new Error('Phiên đăng nhập không hợp lệ'));
        }
      }

      socket.user = decoded;
      next();
    } catch (error) {
      next(new Error('Token không hợp lệ'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`[Socket] Client connected: ${socket.id} - Role: ${socket.user.role}`);

    // Join room theo role
    if (socket.user.role === 'bakery_guest') {
      if (socket.user.bakeryOrderId) {
        socket.user.bakeryOrderId.split(',').forEach(id => {
          if (id) {
            socket.join(`bakery_order_${id}`);
            console.log(`[Socket] Bakery Guest joined room bakery_order_${id}`);
          }
        });
      } else if (socket.handshake.query.bakeryAdmin === 'true') {
        socket.join('bakery_admins');
        console.log(`[Socket] Bakery Admin joined room bakery_admins`);
      }
    } else if (socket.user.role === 'driver') {
      socket.join(`driver_${socket.user.id}`);
      socket.join('drivers');
      console.log(`[Socket] Driver ${socket.user.id} joined driver room`);
    } else if (['admin', 'manager', 'staff'].includes(socket.user.role)) {
      socket.join('admins');
      console.log(`[Socket] Admin ${socket.user.id} joined admin room`);
    } else if (['customer', 'shop'].includes(socket.user.role?.toLowerCase())) {
      socket.join(`customer_${socket.user.id}`);
      socket.join(`shop_${socket.user.id}`);
      socket.emit('customer_notifications_ready');
      console.log(`[Socket] User ${socket.user.id} (${socket.user.role}) joined customer & shop rooms`);
    }

    // Ping/pong
    socket.on('ping', (data) => {
      socket.emit('pong', { timestamp: Date.now(), clientSentAt: data?.clientSentAt || null });
    });

    // Cập nhật vị trí GPS từ tài xế
    socket.on('update_location', async (data) => {
      if (socket.user.role === 'driver') {
        const { lat, lng } = data;
        try {
          const Driver = require('../models/Driver');
          const now = new Date();
          const driver = await Driver.findOneAndUpdate(
            { _id: socket.user.id, isOnline: true },
            {
              currentLocation: { lat, lng, updatedAt: now },
              lastActive: now
            },
            { new: true }
          ).select('name avatar isOnline').lean();

          if (driver && driver.isOnline) {
            const locPayload = {
              driverId: socket.user.id,
              name: driver.name || socket.user.name,
              avatar: driver.avatar,
              lat,
              lng,
              timestamp: Date.now()
            };
            io.to('admins').emit('driver_location_update', locPayload);

            // Phát tọa độ trực tiếp tới Khách hàng / Shop đang có đơn hoạt động với tài xế này
            const Order = require('../models/Order');
            const activeOrders = await Order.find({
              assignedTo: socket.user.id,
              status: { $in: ['ACCEPTED', 'PICKED_UP', 'DELIVERING'] },
              customerId: { $ne: null }
            }).select('_id customerId alofoodDetails.shopId').lean();

            for (const ord of activeOrders) {
              const orderLocPayload = { ...locPayload, orderId: ord._id.toString() };
              if (ord.customerId) {
                const cid = ord.customerId.toString();
                io.to(`customer_${cid}`).emit('driver_location_update', orderLocPayload);
                io.to(`shop_${cid}`).emit('driver_location_update', orderLocPayload);
              }
              if (ord.alofoodDetails?.shopId) {
                io.to(`shop_${ord.alofoodDetails.shopId.toString()}`).emit('driver_location_update', orderLocPayload);
              }
            }
          }
        } catch (e) {
          console.error('[Socket] Lỗi lưu GPS:', e.message);
        }
      }
    });

    // Dừng phát GPS từ tài xế
    socket.on('stop_location', async () => {
      if (socket.user.role === 'driver') {
        try {
          const Driver = require('../models/Driver');
          const driver = await Driver.findByIdAndUpdate(socket.user.id, {
            currentLocation: null
          }, { new: true });
          if (driver) {
            io.to('admins').emit('driver_status_change', {
              driverId: driver._id,
              isOnline: driver.isOnline,
              lat: null,
              lng: null
            });
          }
        } catch (e) {
          console.error('[Socket] Lỗi stop GPS:', e.message);
        }
      }
    });

    socket.on('disconnect', async () => {
      console.log(`[Socket] Client disconnected: ${socket.id}`);
      // LƯU Ý: Không được tự tiện set isOnline = false hay xóa GPS ở đây, 
      // vì tài xế có thể chỉ đang chạy dưới nền (Background) hoặc rớt mạng 4G tạm thời.
    });
  });

  return io;
};

// Helper functions
const sendPushToCustomer = async (order, title, body) => {
  try {
    if (!order.customerId) return;
    const User = require('../models/User');
    const { sendNotification } = require('../utils/notification');
    
    const customerId = order.customerId._id || order.customerId;
    const user = await User.findById(customerId).select('fcmToken role');
    if (user && user.fcmToken) {
      const url = user.role === 'SHOP' ? `/shop/order/${order._id}` : `/customer/order/${order._id}`;
      await sendNotification(user.fcmToken, title, body, { url });
    }
  } catch (err) {
    console.error('[FCM] Lỗi gửi push cho khách hàng từ socket:', err);
  }
};
const broadcastToCreator = (io, order, eventName) => {
  if (order.customerId) {
    const creatorId = order.customerId._id || order.customerId;
    io.to(`customer_${creatorId.toString()}`).emit(eventName, order);
    io.to(`shop_${creatorId.toString()}`).emit(eventName, order);

    // Luôn bắn kèm order_updated để Frontend chỉ cần lắng nghe 1 cục duy nhất cho mọi thay đổi
    if (eventName !== 'order_updated') {
      io.to(`customer_${creatorId.toString()}`).emit('order_updated', order);
      io.to(`shop_${creatorId.toString()}`).emit('order_updated', order);
    }
  }

  // Bắn cho Bakery App qua Socket và gọi Webhook để đồng bộ DB
  if (order.bakeryOrderId) {
    io.to(`bakery_order_${order.bakeryOrderId}`).emit('bakery_order_update', order);
    io.to('bakery_admins').emit('bakery_order_update', order);

    // Gửi Webhook ngầm
    const axios = require('axios');
    axios.post('https://bakery-backend-six.vercel.app/api/shop/orders/webhook', {
      aloShippOrderId: order._id.toString(),
      status: order.status
    }).catch(err => console.error('[Webhook] Lỗi gửi webhook sang Bakery App:', err.message));
  }
};

const emitNewOrder = async (io, order, isSilentAdmin = false) => {
  const plainOrder = typeof order.toObject === 'function' ? order.toObject({ virtuals: true }) : order;
  const nowServer = Date.now();
  const orderWithTime = { ...plainOrder, serverTime: nowServer };
  const isExclusiveAssigned = Array.isArray(plainOrder.pendingAssignTo) && plainOrder.pendingAssignTo.length > 0;
  // Với đơn treo (broadcast cho toàn bộ tài xế, pendingAssignTo rỗng), ép autoAssignNearest = false
  // trong payload gửi xuống nhóm 'drivers' để các bản APK hiện hành hiển thị đếm ngược 10s mà không cần build lại app.
  const driverOrderWithTime = {
    ...orderWithTime,
    autoAssignNearest: isExclusiveAssigned ? Boolean(plainOrder.autoAssignNearest) : false
  };

  if (order.status !== 'DRAFT') {
    // 1. Bắn Socket event NGAY LẬP TỨC kèm serverTime để app tài xế nhận đơn tức thì không bị trễ bởi query FCM
    io.to('drivers').emit('new_order', driverOrderWithTime);

    // 2. Kích hoạt Push Notification (Firebase) song song
    try {
      const Driver = require('../models/Driver');
      
      let query = { isOnline: true, status: 'active', fcmToken: { $ne: '' } };
      if (order.commissionRate != null) {
         if (Number(order.commissionRate) === 15) {
            query.$or = [{ commissionRate: 15 }, { commissionRate: null }, { commissionRate: { $exists: false } }];
         } else {
            query.commissionRate = Number(order.commissionRate);
         }
      }
      
      const drivers = await Driver.find(query);

      // Lọc theo phiên bản app
      const Config = require('../models/Config');
      const appVersionConfig = await Config.findOne({ key: 'APP_VERSION_CONFIG' });
      let validDrivers = drivers;
      if (appVersionConfig?.value?.driverApp?.minVersion) {
        const minVersion = appVersionConfig.value.driverApp.minVersion;
        const v2Parts = minVersion.split('.').map(Number);
        
        validDrivers = drivers.filter(d => {
          if (!d.appVersion) return false;
          const v1Parts = d.appVersion.split('.').map(Number);
          for (let i = 0; i < Math.max(v1Parts.length, v2Parts.length); i++) {
            const p1 = v1Parts[i] || 0;
            const p2 = v2Parts[i] || 0;
            if (p1 < p2) return false;
            if (p1 > p2) return true;
          }
          return true; // Equal
        });
      }

      const tokens = validDrivers.map(d => d.fcmToken);
      
      console.log(`[FCM-DEBUG] Phát nổ Đơn mới: TÌM THẤY ${tokens.length} TÀI XẾ hợp lệ để Gửi Push.`);
      
      if (tokens.length > 0) {
        const feeResponse = order.deliveryFee ? `${order.deliveryFee.toLocaleString('vi-VN')}đ` : 'Thỏa thuận';
        let msgBody = order.driverReminder ? `⚠️ ${order.driverReminder}\n` : '';
        msgBody += `📍 Từ: ${order.pickupAddress}\n🎯 Đến: ${order.deliveryAddress || 'Chưa cập nhật'}\n💵 Phí: ${feeResponse}`;
        
        // Bỏ độ trễ để FCM nổ ngay lập tức cùng lúc với Socket
        sendMultipleNotifications(tokens, '📱 CÓ ĐƠN HÀNG MỚI!', msgBody, { url: '/', orderId: order._id.toString(), type: 'NEW_ORDER' }).catch(err => console.error(err));
      }
    } catch (e) {
      console.log('[FCM-DEBUG] Lời nổ Push emitNewOrder bị lỗi thảm hại:', e.message);
    }
  }
  
  if (!isSilentAdmin) {
    io.to('admins').emit('new_order', orderWithTime);
  } else {
    io.to('admins').emit('order_updated', orderWithTime);
  }
  
  broadcastToCreator(io, orderWithTime, 'new_order');
};

const emitOrderAccepted = (io, order) => {
  io.to('drivers').emit('order_accepted', order);
  io.to('admins').emit('order_accepted', order);
  broadcastToCreator(io, order, 'order_accepted');
  
  const driverName = order.assignedTo?.name || 'Tài xế';
  const isBike = order.serviceType === 'DAT_XE';
  const body = isBike ? `${driverName} đã nhận chuyến và đang đến đón bạn!` : `${driverName} đã nhận đơn và trên đường lấy hàng!`;
  sendPushToCustomer(order, '🛵 Đã có tài xế nhận đơn!', body);
};

const emitOrderPickedUp = (io, order) => {
  io.to('drivers').emit('order_picked_up', order);
  io.to('admins').emit('order_picked_up', order);
  broadcastToCreator(io, order, 'order_picked_up');
  
  const isBike = order.serviceType === 'DAT_XE';
  const body = isBike ? `Tài xế đã đón bạn thành công! Bắt đầu di chuyển...` : `Tài xế đã lấy hàng và bắt đầu giao!`;
  sendPushToCustomer(order, '📦 Đơn hàng đang được di chuyển', body);
};

const emitOrderDelivering = (io, order) => {
  io.to('drivers').emit('order_delivering', order);
  io.to('admins').emit('order_delivering', order);
  broadcastToCreator(io, order, 'order_delivering');
};

const emitOrderCompleted = (io, order) => {
  io.to('drivers').emit('order_completed', order);
  io.to('admins').emit('order_completed', order);
  broadcastToCreator(io, order, 'order_completed');
  
  const isBike = order.serviceType === 'DAT_XE';
  const orderCodeStr = order.orderCode || 'của bạn';
  const body = isBike ? `Chuyến đi ${orderCodeStr} đã hoàn thành. Cảm ơn quý khách!` : `Đơn hàng ${orderCodeStr} đã giao thành công. Cảm ơn quý khách!`;
  sendPushToCustomer(order, '✅ Đơn hàng hoàn tất', body);
};

const emitOrderCancelled = (io, order) => {
  io.to('drivers').emit('order_cancelled', order);
  io.to('admins').emit('order_cancelled', order);
  broadcastToCreator(io, order, 'order_cancelled');
};

const emitDriverStatusChange = (io, driverData) => {
  io.to('admins').emit('driver_status_change', driverData);
};

const emitToDriver = (io, driverId, event, data) => {
  io.to(`driver_${driverId}`).emit(event, data);
};

const emitDebtPaymentRequest = (io, payload) => {
  io.to('admins').emit('debt_payment_request', payload);
};

const emitWalletWithdrawalRequest = (io, payload) => {
  io.to('admins').emit('wallet_withdrawal_request', payload);
};

const emitDriverReportedRain = (io, payload) => {
  io.to('admins').emit('driver_reported_rain', payload);
};

const emitRainModeChanged = (io, payload) => {
  io.emit('rain_mode_changed', payload);
};

module.exports = {
  setupSocket,
  emitNewOrder,
  emitOrderAccepted,
  emitOrderPickedUp,
  emitOrderDelivering,
  emitOrderCompleted,
  emitOrderCancelled,
  emitDriverStatusChange,
  emitToDriver,
  emitDebtPaymentRequest,
  emitWalletWithdrawalRequest,
  emitDriverReportedRain,
  emitRainModeChanged
};
