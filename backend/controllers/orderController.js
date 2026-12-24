const Order = require('../models/Order');
const { isDeliveryProofRequired, completionStatuses } = require('../utils/deliveryProofPolicy');
const Driver = require('../models/Driver');
const Admin = require('../models/Admin');
const User = require('../models/User');
const { validationResult } = require('express-validator');
const { emitNewOrder, emitOrderAccepted, emitOrderPickedUp, emitOrderDelivering, emitOrderCompleted, emitOrderCancelled } = require('../sockets/index');
const { startOfTodayVietnam } = require('../utils/todayVietnam');
const DebtTransaction = require('../models/DebtTransaction');
const { checkDriverDebtBlock, getTodayVN } = require('../utils/debtUtils');
const { findNearestAvailableDriver, findNearestAvailableDriversGroup, findEligibleFulltimeDriver } = require('../utils/driverAssignment');
const { sendNotification, sendMultipleNotifications } = require('../utils/notification');
const Config = require('../models/Config');
const { getDrivingDistance } = require('../utils/distance');


/**
 * Tự động điều phối đơn hàng:
 * - Ưu tiên gán độc quyền cho tài xế Fulltime trong bán kính 1km (đang rảnh 0 đơn, không nợ ví).
 * - Nếu nhiều người: Phân bổ ngẫu nhiên có cân bằng tải (người ít đơn nhất hôm nay).
 * - Có thông báo trong app (Socket) + Thông báo ngoài app (FCM chuông), timeout 30s.
 * - Nếu không có toạ độ hoặc không có Fulltime thỏa mãn -> Đơn Treo phát cho toàn bộ tài xế (Full & Part).
 */
const autoAssignOrBroadcastOrder = async (io, order, excludeDriverIds = [], isSilentAdmin = true, preselectedDriver = null) => {
  if (!io) return;

  const orderId = order._id;
  const payload = typeof order.toObject === 'function' ? order.toObject({ virtuals: true }) : { ...order };

  // 1. Kiểm tra toạ độ điểm lấy
  const hasCoords = payload.pickupCoordinates && 
                    payload.pickupCoordinates.lat != null && 
                    payload.pickupCoordinates.lng != null;

  if (hasCoords) {
    // 2. Quét tài xế Fulltime trong bán kính 1km (đang rảnh 0 đơn)
    const eligibleFulltime = (preselectedDriver && excludeDriverIds.length === 0)
      ? preselectedDriver
      : await findEligibleFulltimeDriver({
          pickupLat: payload.pickupCoordinates.lat,
          pickupLng: payload.pickupCoordinates.lng,
          radiusKm: 1.0,
          commissionRate: payload.commissionRate,
          excludeDriverIds
        });

    if (eligibleFulltime) {
      console.log(`[AutoAssign] Đơn ${orderId} -> Gán độc quyền cho tài xế Fulltime: ${eligibleFulltime.name}`);

      payload.pendingAssignTo = [eligibleFulltime._id];
      payload.timeoutDuration = 30;
      payload.isVipAssigning = false;
      payload.serverTime = Date.now();

      await Order.findByIdAndUpdate(
        orderId,
        {
          pendingAssignTo: [eligibleFulltime._id],
          isVipAssigning: false
        },
        { timestamps: false }
      );

      // Thông báo trong app (Socket)
      io.to(`driver_${eligibleFulltime._id.toString()}`).emit('nearest_order_assignment', payload);
      io.to('admins').emit('new_order', payload);

      // Thông báo ngoài app (FCM Push)
      if (eligibleFulltime.fcmToken) {
        const feeResponse = payload.deliveryFee ? `${payload.deliveryFee.toLocaleString('vi-VN')}đ` : 'Thỏa thuận';
        const msgBody = `📍 Điểm lấy: ${payload.pickupAddress}\n💵 Phí ship: ${feeResponse}`;
        sendMultipleNotifications(
          [eligibleFulltime.fcmToken],
          '🎯 TỔNG ĐÀI ĐIỀU PHỐI GÁN ĐƠN CHO BẠN (FULLTIME)!',
          msgBody,
          { url: '/', orderId: orderId.toString(), type: 'NEAREST_ORDER' }
        ).catch(e => console.log('[Push Fulltime Error]:', e.message));
      }

      // Đặt timeout 30s: Nếu tài xế Fulltime này không nhận -> chuyển sang người tiếp theo hoặc nổ đơn treo
      setTimeout(async () => {
        try {
          const checkOrder = await Order.findById(orderId);
          const isStillAssignedToThisDriver =
            checkOrder &&
            checkOrder.status === 'PENDING' &&
            Array.isArray(checkOrder.pendingAssignTo) &&
            checkOrder.pendingAssignTo.some(id => id.toString() === eligibleFulltime._id.toString());

          if (isStillAssignedToThisDriver) {
            console.log(`[AutoAssign] Tài xế Fulltime ${eligibleFulltime.name} hết 30s không nhận đơn ${orderId} -> Tìm người tiếp theo hoặc Đơn treo`);
            // Gỡ đơn khỏi màn hình của tài xế vừa hết 30s
            io.to(`driver_${eligibleFulltime._id.toString()}`).emit('order_cancelled', { _id: orderId.toString() });

            const updated = await Order.findOneAndUpdate(
              { _id: orderId, status: 'PENDING' },
              {
                $addToSet: { rejectedBy: eligibleFulltime._id }
              },
              { new: true, timestamps: false }
            );
            if (updated) {
              await autoAssignOrBroadcastOrder(io, updated, updated.rejectedBy || [], true);
            }
          }
        } catch (e) {
          console.error('[AutoAssign Timeout Handler Error]:', e);
        }
      }, 30000);

      return;
    }
  }

  // 3. Không có toạ độ HOẶC Không có tài xế Fulltime rảnh trong 1km -> ĐƠN TREO (BROADCAST POOL)
  console.log(`[AutoAssign] Đơn ${orderId} chuyển thành ĐƠN TREO cho toàn bộ tài xế`);
  const broadcastAt = new Date();
  const updatedBroadcastOrder = await Order.findByIdAndUpdate(
    orderId,
    { pendingAssignTo: [], isVipAssigning: false, updatedAt: broadcastAt },
    { new: true, timestamps: false }
  );
  payload.updatedAt = updatedBroadcastOrder ? updatedBroadcastOrder.updatedAt : broadcastAt;
  payload.pendingAssignTo = [];
  payload.isVipAssigning = false;
  emitNewOrder(io, payload, isSilentAdmin);
};

const isAppVersionLower = (driverVersion, minVersion) => {
  if (!driverVersion) return true;
  const v1Parts = driverVersion.split('.').map(Number);
  const v2Parts = minVersion.split('.').map(Number);
  for (let i = 0; i < Math.max(v1Parts.length, v2Parts.length); i++) {
    const p1 = v1Parts[i] || 0;
    const p2 = v2Parts[i] || 0;
    if (p1 < p2) return true;
    if (p1 > p2) return false;
  }
  return false;
};


const refundOrderDebtIfAny = async (orderId) => {
  try {
    const debtTxList = await DebtTransaction.find({ 
      orderId: orderId, 
      type: 'FEE_DEDUCTION',
      status: 'SUCCESS'  // Chỉ hoàn nợ đã SUCCESS
    });
    
    for (const debtTx of debtTxList) {
      if (debtTx.driverId) {
        await Driver.findByIdAndUpdate(debtTx.driverId, { 
          $inc: { walletDebt: -debtTx.amount } 
        });
        
        await DebtTransaction.create({
          driverId: debtTx.driverId,
          orderId: orderId,
          type: 'PAYMENT',
          amount: -debtTx.amount,
          targetDate: debtTx.targetDate, // Đúng ngày gốc, không fallback
          status: 'SUCCESS',
          description: `Hoàn nợ do hủy/xóa đơn`
        });
        
        await DebtTransaction.findByIdAndUpdate(debtTx._id, { 
          description: (debtTx.description || '') + ' [HOÀN DO HỦY ĐƠN]'
        });
        
        console.log(`[REFUND DEBT] Hoàn lại ${debtTx.amount}đ cho tài xế ${debtTx.driverId} do đơn bị hủy/xóa.`);
      }
    }
  } catch (err) {
    console.error('Error refunding order debt:', err);
  }
};

const getLateNightSurchargeDriverReminder = async () => {
  try {
    const surchargeDoc = await Config.findOne({ key: 'LATE_NIGHT_SURCHARGE_CONFIG' });
    let cfg = { level1: { time: '22:30', amount: 3000 }, level2: { time: '23:30', amount: 5000 }, endTime: '06:00' };
    if (surchargeDoc && surchargeDoc.value) {
      cfg = surchargeDoc.value;
    }

    if (cfg) {
      const parseTime = (timeStr) => {
        if (!timeStr) return null;
        const parts = timeStr.split(':');
        return { h: parseInt(parts[0], 10) || 0, m: parseInt(parts[1], 10) || 0 };
      };
      
      const l1 = parseTime(cfg.level1?.time);
      const l2 = parseTime(cfg.level2?.time);
      const e = parseTime(cfg.endTime);
      
      if (l1 && l2 && e) {
        const vnTime = new Date(new Date().toLocaleString("en-US", {timeZone: "Asia/Ho_Chi_Minh"}));
        const currentTotalMinutes = vnTime.getHours() * 60 + vnTime.getMinutes();
        
        const l1Total = l1.h * 60 + l1.m;
        const l2Total = l2.h * 60 + l2.m;
        const eTotal = e.h * 60 + e.m;
        
        const isBetween = (startMins, endMins, current) => {
          if (startMins <= endMins) {
            return current >= startMins && current <= endMins;
          } else {
            return current >= startMins || current <= endMins;
          }
        };
        
        let surchargeStr = '';
        if (isBetween(l2Total, eTotal, currentTotalMinutes)) {
          surchargeStr = `[ĐƠN KHUYA SAU ${cfg.level2?.time} - Đã cộng phụ phí ${(cfg.level2?.amount || 0).toLocaleString('vi-VN')}đ vào tiền ship]`;
        } else if (isBetween(l1Total, eTotal, currentTotalMinutes)) {
          surchargeStr = `[ĐƠN KHUYA SAU ${cfg.level1?.time} - Đã cộng phụ phí ${(cfg.level1?.amount || 0).toLocaleString('vi-VN')}đ vào tiền ship]`;
        }
        
        return surchargeStr;
      }
    }
  } catch (err) {
    console.error('Lỗi check phụ phí khuya khi tạo đơn:', err);
  }
  return '';
};

const getLateNightSurchargeAmount = async () => {
  try {
    const surchargeDoc = await Config.findOne({ key: 'LATE_NIGHT_SURCHARGE_CONFIG' });
    let cfg = { level1: { time: '22:30', amount: 3000 }, level2: { time: '23:30', amount: 5000 }, endTime: '06:00' };
    if (surchargeDoc && surchargeDoc.value) {
      cfg = surchargeDoc.value;
    }

    if (cfg) {
      const parseTime = (timeStr) => {
        if (!timeStr) return null;
        const parts = timeStr.split(':');
        return { h: parseInt(parts[0], 10) || 0, m: parseInt(parts[1], 10) || 0 };
      };
      
      const l1 = parseTime(cfg.level1?.time);
      const l2 = parseTime(cfg.level2?.time);
      const e = parseTime(cfg.endTime);
      
      if (l1 && l2 && e) {
        const vnTime = new Date(new Date().toLocaleString("en-US", {timeZone: "Asia/Ho_Chi_Minh"}));
        const currentTotalMinutes = vnTime.getHours() * 60 + vnTime.getMinutes();
        
        const l1Total = l1.h * 60 + l1.m;
        const l2Total = l2.h * 60 + l2.m;
        const eTotal = e.h * 60 + e.m;
        
        const isBetween = (startMins, endMins, current) => {
          if (startMins <= endMins) {
            return current >= startMins && current <= endMins;
          } else {
            return current >= startMins || current <= endMins;
          }
        };
        
        if (isBetween(l2Total, eTotal, currentTotalMinutes)) {
          return (cfg.level2?.amount || 0);
        } else if (isBetween(l1Total, eTotal, currentTotalMinutes)) {
          return (cfg.level1?.amount || 0);
        }
      }
    }
  } catch (err) {
    console.error('Lỗi tính toán phụ phí khuya:', err);
  }
  return 0;
};

const getRainSurchargeConfig = async () => {
  try {
    const surchargeDoc = await Config.findOne({ key: 'RAIN_SURCHARGE_CONFIG' });
    if (surchargeDoc && surchargeDoc.value) {
      return {
        isEnabled: false, // Rain is approved per report/driver; never applied to unassigned orders.
        approvalMode: 'PER_REPORT',
        amount: Number(surchargeDoc.value.amount) || 5000,
        updatedAt: surchargeDoc.value.updatedAt || surchargeDoc.updatedAt,
        reportedBy: surchargeDoc.value.reportedBy || null
      };
    }
  } catch (err) {
    console.error('Lỗi lấy cấu hình phụ phí mưa:', err);
  }
  return { isEnabled: false, amount: 5000, updatedAt: null, reportedBy: null };
};

const getRainSurchargeDriverReminder = async () => {
  try {
    const rainCfg = await getRainSurchargeConfig();
    if (rainCfg.isEnabled && rainCfg.amount > 0) {
      return `[ĐANG MƯA - Đã cộng phụ phí mưa ${rainCfg.amount.toLocaleString('vi-VN')}đ vào tiền ship]`;
    }
  } catch (err) {
    console.error('Lỗi tạo lời nhắc phụ phí mưa:', err);
  }
  return '';
};

const orderController = {
  getLateNightSurchargeDriverReminder,
  getLateNightSurchargeAmount,
  getRainSurchargeConfig,
  getRainSurchargeDriverReminder,

  // GET /api/orders - Lấy danh sách đơn hàng
  getAllOrders: async (req, res) => {
    try {
      const { status, driverId, page = 1, limit = 50 } = req.query;

      let query = {};

      if (status === 'RATED' || req.query.hasRating === 'true') {
        query['driverRating.stars'] = { $exists: true, $gt: 0 };
      } else if (status === 'SCHEDULED') {
        query.status = 'DRAFT';
        query.scheduledPublishAt = { $ne: null };
      } else if (status === 'DRAFT') {
        query.status = 'DRAFT';
        query.$or = [{ scheduledPublishAt: null }, { scheduledPublishAt: { $exists: false } }];
      } else if (status) {
        const statuses = status.split(',').map(s => s.trim().toUpperCase());
        query.status = statuses.length === 1 ? statuses[0] : { $in: statuses };
      }

      if (driverId) {
        query.assignedTo = driverId;
      }

      if (req.query.search) {
        const searchRegex = new RegExp(req.query.search, 'i');
        
        // Tìm các tài xế có tên hoặc SĐT khớp với từ khóa
        const matchingDrivers = await Driver.find({
          $or: [{ name: searchRegex }, { phone: searchRegex }]
        }).select('_id');
        const driverIds = matchingDrivers.map(d => d._id);

        query.$or = [
          { customerPhone: searchRegex },
          { customerName: searchRegex },
          { pickupAddress: searchRegex },
          { deliveryAddress: searchRegex },
          { senderPhone: searchRegex },
          { receiverPhone: searchRegex }
        ];

        if (driverIds.length > 0) {
          query.$or.push({ assignedTo: { $in: driverIds } });
        }

        // Xử lý tìm theo OrderCode (bất cứ chuỗi nào khớp id)
        const pureSearch = req.query.search.replace(/^DH/i, '').toLowerCase();
        if (pureSearch.length > 0) {
          query.$or.push({ $expr: { $regexMatch: { input: { $toString: "$_id" }, regex: pureSearch, options: "i" } } });
        }
      }

      const skip = (parseInt(page) - 1) * parseInt(limit);

      const [orders, total] = await Promise.all([
        Order.find(query)
          .populate('assignedTo', 'name phone driverCode vehicleType licensePlate avatar currentLocation')
          .populate('createdBy', 'name')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(parseInt(limit))
          .lean(),
        Order.countDocuments(query)
      ]);

      res.status(200).json({
        success: true,
        data: orders,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(total / parseInt(limit)),
          totalItems: total
        }
      });
    } catch (error) {
      console.error('Error getAllOrders:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server khi lấy danh sách đơn hàng',
        error: error.message
      });
    }
  },

  // GET /api/orders/available - Lấy đơn hàng available cho driver
  getAvailableOrders: async (req, res) => {
    try {
      const driver = await Driver.findById(req.driver._id);
      
      const origin = req.headers['origin'] || req.headers['referer'] || '';
      const isWeb = origin.includes('aloshipp.com') || origin.includes('vercel.app') || req.headers['x-device-platform'] === 'web';
      
      if (!isWeb) {
        const appVersionConfig = await Config.findOne({ key: 'APP_VERSION_CONFIG' });
        if (appVersionConfig?.value?.driverApp?.minVersion) {
          if (isAppVersionLower(driver.appVersion, appVersionConfig.value.driverApp.minVersion)) {
            return res.status(200).json({
              success: true,
              count: 0,
              data: [],
              message: 'Vui lòng cập nhật ứng dụng lên phiên bản mới nhất trên CH Play / App Store để xem đơn!'
            });
          }
        }
      }

      const driverRate = driver.commissionRate ? Number(driver.commissionRate) : 15;

      const orders = await Order.find({ 
        status: 'PENDING',
        $or: [
          { pendingAssignTo: { $exists: false } },
          { pendingAssignTo: null },
          { pendingAssignTo: { $size: 0 } },
          { pendingAssignTo: req.driver._id }
        ],
        $and: [
          {
            $or: [
              { commissionRate: null },
              { commissionRate: { $exists: false } },
              { commissionRate: driverRate }
            ]
          }
        ]
      })
        .populate('createdBy', 'name')
        .sort({ createdAt: -1 })
        .lean();

      const nowServer = Date.now();
      const ordersWithServerTime = orders.map(o => {
        const isExclusiveAssigned = Array.isArray(o.pendingAssignTo) && o.pendingAssignTo.length > 0;
        return {
          ...o,
          // Đơn treo (pendingAssignTo rỗng) trả về autoAssignNearest: false cho tài xế để APK hiện tại đếm ngược 10s
          autoAssignNearest: isExclusiveAssigned ? Boolean(o.autoAssignNearest) : false,
          serverTime: nowServer
        };
      });

      res.status(200).json({
        success: true,
        serverTime: nowServer,
        count: ordersWithServerTime.length,
        data: ordersWithServerTime
      });
    } catch (error) {
      console.error('Error getAvailableOrders:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  },

  // GET /api/orders/my - Lấy đơn của tài xế hiện tại
  getMyOrders: async (req, res) => {
    try {
      const { status, limit, page } = req.query;
      let query = { assignedTo: req.driver._id };

      if (status) {
        query.status = status.toUpperCase();
      }

      let queryExec = Order.find(query)
        .populate('createdBy', 'name')
        .sort({ createdAt: -1 });

      const parsedLimit = limit === 'all' ? 0 : (parseInt(limit, 10) || 1000);
      if (parsedLimit > 0) {
        if (page && parseInt(page, 10) > 1) {
          queryExec = queryExec.skip((parseInt(page, 10) - 1) * parsedLimit);
        }
        queryExec = queryExec.limit(parsedLimit);
      }

      const [orders, total] = await Promise.all([
        queryExec.lean(),
        Order.countDocuments(query)
      ]);

      res.status(200).json({
        success: true,
        count: orders.length,
        total,
        data: orders
      });
    } catch (error) {
      console.error('Error getMyOrders:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  },

  // GET /api/orders/:id - Lấy chi tiết đơn hàng
  getOrderById: async (req, res) => {
    try {
      const { id } = req.params;

      const order = await Order.findById(id)
        .populate('assignedTo', 'name phone driverCode vehicleType licensePlate avatar currentLocation')
        .populate('createdBy', 'name')
        .lean();

      if (!order) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy đơn hàng'
        });
      }

      // Xử lý Hiển thị "Tiền thưởng KPI Tạm tính" (Cho Tài Xế xem trước viễn cảnh khi họ chuẩn bị đi Giao)
      if (order.assignedTo && ['ACCEPTED', 'PICKED_UP', 'DELIVERING'].includes(order.status) && !order.kpiBonus) {
        try {
          const todayStrVN = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
          const startOfDayUTC = new Date(`${todayStrVN}T00:00:00.000+07:00`);
          const endOfDayUTC = new Date(`${todayStrVN}T23:59:59.999+07:00`);

          const todayCount = await Order.countDocuments({
            status: 'COMPLETED',
            assignedTo: order.assignedTo._id || order.assignedTo,
            deliveredAt: { $gte: startOfDayUTC, $lte: endOfDayUTC }
          });

          const prospective = todayCount + 1;
          if (prospective >= 17 && prospective < 25) {
            order.kpiBonus = 1000;
            order.isExpectedKpi = true;
          } else if (prospective >= 25) {
            order.kpiBonus = 2000;
            order.isExpectedKpi = true;
          }
        } catch (e) { console.error('Error calculating prospective KPI:', e); }
      }

      const nowServer = Date.now();
      order.serverTime = nowServer;
      if (req.driver && order.status === 'PENDING') {
        const isExclusiveAssigned = Array.isArray(order.pendingAssignTo) && order.pendingAssignTo.length > 0;
        if (!isExclusiveAssigned) {
          order.autoAssignNearest = false;
        }
      }

      res.status(200).json({
        success: true,
        serverTime: nowServer,
        data: order
      });
    } catch (error) {
      console.error('Error getOrderById:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server khi lấy chi tiết đơn hàng'
      });
    }
  },

  // POST /api/orders - Tạo đơn hàng mới (Admin)
  createOrder: async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: 'Dữ liệu không hợp lệ',
          errors: errors.array()
        });
      }

      const { 
        customerName, customerPhone, pickupPhone, pickupAddress, deliveryAddress, 
        items, note, driverReminder, codAmount, deliveryFee, extraSurcharge, adminBonus, pickupCoordinates, deliveryCoordinates, 
        scheduledPublishAt, forceAssignDriverId, commissionRate, serviceType, subServiceType,
        senderPhone, receiverPhone, receiverPhone2, rideDetails, financialDetails, packageDetails, autoAssignNearest, batchedDeliveries, feePaidBy
      } = req.body;

      let didAdminForceAssign = false;
      let forceAssignedDriverFcm = null;

      if (forceAssignDriverId) {
        const Driver = require('../models/Driver');

        const driver = await Driver.findById(forceAssignDriverId);
        if (!driver || driver.status !== 'active') {
          return res.status(400).json({ success: false, message: 'Tài xế không hợp lệ hoặc đã bị khóa.' });
        }

        // Kiểm tra công nợ (dùng hàm chung — chỉ chặn nợ CŨ, bỏ qua nợ hôm nay)
        const debtCheck = await checkDriverDebtBlock(forceAssignDriverId);
        if (debtCheck.blocked) {
          return res.status(400).json({
            success: false,
            message: `Tài xế này đang MẮC NỢ CŨ CHƯA THANH TOÁN (${debtCheck.details.oldDebtDate}). Hệ thống đã chặn gán đơn!`
          });
        }

        didAdminForceAssign = true;
        forceAssignedDriverFcm = driver.fcmToken;
        await Driver.findByIdAndUpdate(forceAssignDriverId, {
          idleSince: new Date(),
          idleWarningLevel: 0,
          idleWarningSentAt: null,
          idleConfirmedAt: null,
          idleLockedUntil: null,
          idleOfflineAt: null,
          idleAccumulatedMs: 0
        });
      }

      const surchargeReminder = await getLateNightSurchargeDriverReminder();
      const rainReminder = await getRainSurchargeDriverReminder();
      const rainConfig = await getRainSurchargeConfig();
      const reminders = [driverReminder, surchargeReminder, rainReminder].filter(Boolean);
      const finalDriverReminder = reminders.join('\n');

      let finalDeliveryFee = Number(deliveryFee) || 0;
      let calculatedSurcharge = await getLateNightSurchargeAmount();
      let finalExtraSurcharge = extraSurcharge || calculatedSurcharge;
      
      let isRainSurchargeApplied = false;
      let rainSurchargeAmount = 0;
      if (rainConfig && rainConfig.isEnabled && rainConfig.amount > 0) {
        const rainFee = Number(rainConfig.amount) || 5000;
        finalDeliveryFee += rainFee;
        isRainSurchargeApplied = true;
        rainSurchargeAmount = rainFee;
      }

      const isAutoAssignMode = (String(autoAssignNearest) === 'true' || autoAssignNearest === true);
      let eligibleFulltime = null;
      if (isAutoAssignMode && !didAdminForceAssign && !scheduledPublishAt && pickupCoordinates?.lat != null && pickupCoordinates?.lng != null) {
        eligibleFulltime = await findEligibleFulltimeDriver({
          pickupLat: pickupCoordinates.lat,
          pickupLng: pickupCoordinates.lng,
          radiusKm: 1.0,
          commissionRate: commissionRate !== undefined ? commissionRate : null
        });
      }

      const order = new Order({
        serviceType: serviceType || 'GIAO_HANG',
        subServiceType: subServiceType || null,
        customerName,
        customerPhone,
        pickupPhone: pickupPhone || '',
        pickupAddress,
        deliveryAddress,
        items: items || [],
        note: note || '',
        driverReminder: finalDriverReminder || '',
        codAmount: codAmount || 0,
        deliveryFee: finalDeliveryFee,
        extraSurcharge: finalExtraSurcharge,
        isRainSurchargeApplied,
        rainSurchargeAmount,
        adminBonus: adminBonus || 0,
        commissionRate: commissionRate !== undefined ? commissionRate : null,
        senderPhone: senderPhone || '',
        receiverPhone: receiverPhone || '',
        receiverPhone2: receiverPhone2 || '',
        rideDetails: rideDetails || {},
        financialDetails: financialDetails || {},
        packageDetails: packageDetails || {},
        pickupCoordinates,
        deliveryCoordinates,
        batchedDeliveries: batchedDeliveries || [],
        feePaidBy: feePaidBy || 'RECEIVER',
        status: didAdminForceAssign ? 'ACCEPTED' : (scheduledPublishAt ? 'DRAFT' : 'PENDING'),
        assignedTo: didAdminForceAssign ? forceAssignDriverId : undefined,
        acceptedAt: didAdminForceAssign ? new Date() : undefined,
        scheduledPublishAt: scheduledPublishAt ? new Date(scheduledPublishAt) : null,
        autoAssignNearest: isAutoAssignMode,
        pendingAssignTo: eligibleFulltime ? [eligibleFulltime._id] : [],
        createdBy: req.admin._id,
        ipAddress: req.ip
      });

      await order.save();

      if (didAdminForceAssign) {
        await order.populate('assignedTo', 'name phone driverCode');
      }

      // Emit socket — plain object để createdAt luôn có trong JSON (Mongoose doc đôi khi serialize lệch)
      if (req.io && !scheduledPublishAt) {
        const payload = typeof order.toObject === 'function'
          ? order.toObject({ virtuals: true })
          : order;
          
        if (didAdminForceAssign) {
          req.io.to(`driver_${forceAssignDriverId.toString()}`).emit('force_assigned', payload);
          req.io.to('admins').emit('new_order', payload);
          
          if (forceAssignedDriverFcm) {
            const { sendMultipleNotifications } = require('../utils/notification');
            const feeResponse = payload.deliveryFee ? `${payload.deliveryFee.toLocaleString('vi-VN')}đ` : 'Thỏa thuận';
            let msgBody = `📍 Đơn: ${payload.pickupAddress}\n💵 Phí: ${feeResponse}`;
            await sendMultipleNotifications([forceAssignedDriverFcm], '🎯 TỔNG ĐÀI ĐIỀU PHỐI ĐƠN CHO MÌNH!', msgBody, { url: `/order/${payload._id}`, orderId: payload._id.toString() }).catch(e => console.log('Push lỗi', e));
          }
        } else {
          if (isAutoAssignMode) {
            await autoAssignOrBroadcastOrder(req.io, payload, [], true, eligibleFulltime);
          } else {
            emitNewOrder(req.io, payload, true);
          }
        }
      } else if (req.io && scheduledPublishAt) {
        req.io.to('admins').emit('new_order', order);
      }

      console.log(`[Order] Created: ${order._id} by ${req.admin.name}`);

      res.status(201).json({
        success: true,
        message: 'Tạo đơn hàng thành công',
        data: order
      });
    } catch (error) {
      console.error('Error createOrder:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server khi tạo đơn hàng'
      });
    }
  },

  // POST /api/orders/customer - Tạo đơn hàng (Customer / Shop)
  createCustomerOrder: async (req, res) => {
    try {
      const customerId = req.customer._id;

      if (req.customer.verificationStatus && req.customer.verificationStatus !== 'VERIFIED') {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_NOT_VERIFIED',
          verificationStatus: req.customer.verificationStatus,
          message: req.customer.verificationStatus === 'PENDING'
            ? 'Tài khoản của bạn đang chờ Admin xác minh SĐT/Zalo. Vui lòng đợi trong giây lát hoặc liên hệ Hotline để được duyệt nhanh!'
            : req.customer.verificationStatus === 'REJECTED'
            ? `Tài khoản của bạn bị từ chối xác minh: ${req.customer.rejectReason || 'Vui lòng liên hệ Admin'}`
            : 'Tài khoản chưa được xác minh số điện thoại. Vui lòng gửi yêu cầu xác minh để tiếp tục đặt đơn.'
        });
      }
      if (req.body.voucherCode) req.body = await require('../utils/vouchers').authoritativeVoucherPrice(req.body);
      const {
        serviceType, subServiceType, customerName, customerPhone, pickupPhone,
        senderName, senderPhone, receiverName, receiverPhone, receiverPhone2,
        pickupAddress, deliveryAddress, pickupCoordinates, deliveryCoordinates,
        items, note, packageDetails, rideDetails, financialDetails, codAmount, extraSurcharge, batchedDeliveries, feePaidBy, autoAssignNearest
      } = req.body;

      const normalizedPackage = await require('../utils/parcelPricing').quoteParcel(packageDetails || {});
      if (!['GIAO_HANG', 'MUA_HO'].includes(serviceType || 'GIAO_HANG') && normalizedPackage.kind !== 'NORMAL') return res.status(400).json({ success: false, message: 'Loại hàng đặc biệt chỉ áp dụng đơn giao/lấy hàng riêng.' });
      const surchargeReminder = await getLateNightSurchargeDriverReminder();
      const rainReminder = await getRainSurchargeDriverReminder();
      const rainConfig = await getRainSurchargeConfig();
      const combinedReminders = [surchargeReminder, rainReminder].filter(Boolean).join('\n');
      
      let finalDeliveryFee = Number(req.body.deliveryFee) || 0;
      let finalExtraSurcharge = Number(extraSurcharge) || 0;
      const resolvedServiceType = serviceType || 'GIAO_HANG';

      let isRainSurchargeApplied = false;
      let rainSurchargeAmount = 0;
      if (rainConfig && rainConfig.isEnabled && rainConfig.amount > 0) {
        isRainSurchargeApplied = true;
        rainSurchargeAmount = Number(rainConfig.amount) || 5000;
      }

      // Đơn MUA_HO của Khách hàng và Cửa hàng luôn cộng thêm 5.000đ phí mua hộ mỗi đơn
      if (resolvedServiceType === 'MUA_HO' && !req.body.purchaseFeeIncluded) {
        finalDeliveryFee += 5000;
      }

      // Quét trước tài xế Fulltime rảnh trong bán kính 1km TRƯỚC KHI LƯU DATABASE để tránh lộ đơn treo cho Part-time
      let eligibleFulltime = null;
      const hasCoords = pickupCoordinates && 
                        pickupCoordinates.lat != null && 
                        pickupCoordinates.lng != null;

      if (hasCoords) {
        eligibleFulltime = await findEligibleFulltimeDriver({
          pickupLat: pickupCoordinates.lat,
          pickupLng: pickupCoordinates.lng,
          radiusKm: 1.0,
          commissionRate: null
        });
      }

      const order = new Order({
        serviceType: resolvedServiceType,
        subServiceType: subServiceType || null,
        customerId,
        customerName: customerName || req.customer.name,
        customerPhone: customerPhone || req.customer.phone,
        pickupPhone: pickupPhone || '',
        senderName: senderName || '',
        senderPhone: senderPhone || '',
        receiverName: receiverName || '',
        receiverPhone: receiverPhone || '',
        receiverPhone2: receiverPhone2 || '',
        pickupAddress,
        deliveryAddress: deliveryAddress || '',
        pickupCoordinates,
        deliveryCoordinates: deliveryCoordinates || null,
        items: items || [],
        note: note || '',
        driverReminder: [combinedReminders, normalizedPackage.kind !== 'NORMAL' ? `Loại hàng: ${normalizedPackage.description}` : ''].filter(Boolean).join('\n'),
        packageDetails: { ...packageDetails, ...normalizedPackage },
        rideDetails: rideDetails || {},
        financialDetails: financialDetails || {},
        batchedDeliveries: batchedDeliveries || [],
        codAmount: codAmount || 0,
        extraSurcharge: finalExtraSurcharge,
        deliveryFee: finalDeliveryFee,
        isRainSurchargeApplied,
        rainSurchargeAmount,
        feePaidBy: feePaidBy || 'RECEIVER',
        status: 'PENDING',
        autoAssignNearest: true, // Đơn khách/quán luôn ưu tiên tự động gán Fulltime gần
        pendingAssignTo: eligibleFulltime ? [eligibleFulltime._id] : [],
        ipAddress: req.ip
      });

      await require('../utils/vouchers').attachVoucher(order, req.body.voucherCode, req.customer);
      await order.save();

      if (req.io) {
        const payload = typeof order.toObject === 'function' ? order.toObject({ virtuals: true }) : order;
        await autoAssignOrBroadcastOrder(req.io, payload, [], false, eligibleFulltime);
      }

      // --- Bắn Push Notification cho Admin ---
      try {
        const admins = await Admin.find({ fcmToken: { $exists: true, $ne: null } });
        const tokens = admins.map(a => a.fcmToken).filter(t => t);
        if (tokens.length > 0) {
          const title = '🔔 Có đơn đặt xe mới!';
          const body = `Khách hàng ${order.customerName || 'ẩn danh'} vừa tạo đơn ${order.serviceType || 'mới'}.`;
          await sendMultipleNotifications(tokens, title, body, { url: '/orders' });
        }
      } catch (err) {
        console.error('Error sending push to admin:', err);
      }
      // ---------------------------------------

      console.log(`[Order] Created (Customer App): ${order._id} by ${req.customer.phone}`);

      res.status(201).json({
        success: true,
        message: 'Tạo đơn hàng thành công',
        data: order
      });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ success: false, message: error.message });
      console.error('Error createCustomerOrder:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi tạo đơn hàng' });
    }
  },

  // GET /api/orders/customer/my - Khách lấy đơn của mình
  getCustomerOrders: async (req, res) => {
    try {
      const orders = await Order.find({ customerId: req.customer._id })
        .populate('assignedTo', 'name phone driverCode vehicleType licensePlate avatar currentLocation')
        .sort({ createdAt: -1 })
        .lean();

      res.status(200).json({
        success: true,
        data: orders
      });
    } catch (error) {
      console.error('Error getCustomerOrders:', error);
      res.status(500).json({ success: false, message: 'Lỗi server' });
    }
  },

  // PUT /api/orders/:id - Sửa thông tin đơn hàng / Thu hồi đơn (Admin)
  updateOrder: async (req, res) => {
    try {
      const { id } = req.params;
      const {
        customerName, customerPhone, pickupPhone, pickupAddress, deliveryAddress, senderPhone, receiverPhone, receiverPhone2,
        pickupCoordinates, deliveryCoordinates,
        items, note, driverReminder, codAmount, deliveryFee, extraSurcharge, status, adminBonus,
        bulkyFee, surcharge, // Các phí mới
        packageDescription, // Chi tiết Hàng hóa / Mua hộ
        vehicleClass, // Cập nhật loại xe nếu cần
        bankName, bankAccount, bankAccountName, transactionAmount, // Nạp Rút
        forceAssignDriverId, // Cờ Admin cướp quyền Gán đơn
        commissionRate, // Tỉ lệ chiết khấu riêng
        scheduledPublishAt, // Hẹn giờ lên đơn
        batchedDeliveries, // Cập nhật mảng Đơn ghép
        autoAssignNearest, // Cờ tự động gán đơn gần nhất
        feePaidBy // Người trả phí ship (RECEIVER: Khách trả, SENDER: Shop trả)
      } = req.body;
      const orderToUpdate = await Order.findById(id);
      if (!orderToUpdate) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });
      }

      // Đánh dấu là Admin đã xem/chỉnh sửa đơn này
      orderToUpdate.adminReviewed = true;

      const isAutoAssignMode = autoAssignNearest !== undefined
        ? (String(autoAssignNearest) === 'true' || autoAssignNearest === true)
        : Boolean(orderToUpdate.autoAssignNearest);

      // 1. CẬP NHẬT TRẠNG THÁI (STATUS) THEO YÊU CẦU
      let shouldDispatchOrder = false;
      const wasAssigned = Boolean(orderToUpdate.assignedTo);
      const isUnassigningDriver = wasAssigned && forceAssignDriverId === '' && status !== 'DRAFT';

      // Xử lý nhánh "Thu hồi về Lưu Nháp (DRAFT)" (Gỡ bỏ tài xế, ẩn khỏi chợ)
      if (status === 'DRAFT') {
        const wasNotDraft = orderToUpdate.status !== 'DRAFT';
        orderToUpdate.status = 'DRAFT';
        orderToUpdate.assignedTo = null;
        orderToUpdate.acceptedAt = undefined;
        orderToUpdate.pickedUpAt = undefined;
        orderToUpdate.cancelReason = undefined; // Bắt buộc xóa Lý do hủy lỗi cũ để khi Treo lại không bị Rống Chuông Admin
        orderToUpdate.pendingAssignTo = [];
        orderToUpdate.rejectedBy = [];

        // Tước đơn khỏi map của Admin và xóa trên App của tài xế (như hủy nhưng thực ra là thu hồi ẩn)
        if (wasNotDraft && req.io) {
          req.io.emit('order_cancelled', { _id: orderToUpdate._id.toString(), status: 'DRAFT' }); // Báo driver gỡ đơn
        }
      } else if (
        !forceAssignDriverId &&
        (
          status === 'PENDING' ||
          isUnassigningDriver ||
          (autoAssignNearest !== undefined && orderToUpdate.status === 'PENDING')
        )
      ) {
        // Đưa đơn lên PENDING (từ DRAFT lên PENDING, hoặc sửa lại cấu hình gán tự động / đơn treo, hoặc gỡ tài xế cũ ra để gán/treo lại)
        if (orderToUpdate.status !== 'DRAFT' && req.io) {
          req.io.emit('order_cancelled', { _id: orderToUpdate._id.toString(), status: 'DRAFT' }); // Báo driver gỡ đơn cũ trước khi phát lại
        }
        orderToUpdate.status = 'PENDING';
        orderToUpdate.assignedTo = null;
        orderToUpdate.acceptedAt = undefined;
        orderToUpdate.pickedUpAt = undefined;
        orderToUpdate.cancelReason = undefined;
        orderToUpdate.pendingAssignTo = [];
        orderToUpdate.rejectedBy = [];
        shouldDispatchOrder = true;
      }

      // 2. GÁN CÁC THÔNG SỐ TEXT VÀ TÀI CHÍNH
      if (customerName) orderToUpdate.customerName = customerName;
      if (customerPhone) orderToUpdate.customerPhone = customerPhone;
      if (pickupPhone !== undefined) orderToUpdate.pickupPhone = pickupPhone;
      if (senderPhone !== undefined) orderToUpdate.senderPhone = senderPhone;
      if (receiverPhone !== undefined) orderToUpdate.receiverPhone = receiverPhone;
      if (receiverPhone2 !== undefined) orderToUpdate.receiverPhone2 = receiverPhone2;
      if (pickupAddress !== undefined) orderToUpdate.pickupAddress = pickupAddress;
      if (deliveryAddress !== undefined) orderToUpdate.deliveryAddress = deliveryAddress;
      if (pickupCoordinates !== undefined) orderToUpdate.pickupCoordinates = pickupCoordinates;
      if (deliveryCoordinates !== undefined) orderToUpdate.deliveryCoordinates = deliveryCoordinates;
      if (items !== undefined) orderToUpdate.items = items;
      if (note !== undefined) orderToUpdate.note = note;
      if (driverReminder !== undefined) orderToUpdate.driverReminder = driverReminder;
      if (codAmount !== undefined) orderToUpdate.codAmount = codAmount;
      if (extraSurcharge !== undefined) orderToUpdate.extraSurcharge = extraSurcharge;
      if (feePaidBy !== undefined) orderToUpdate.feePaidBy = feePaidBy;
      
      let isDeliveryFeeChanged = false;
      if (deliveryFee !== undefined) {
        if (orderToUpdate.deliveryFee !== deliveryFee && deliveryFee > 0) isDeliveryFeeChanged = true;
        orderToUpdate.deliveryFee = deliveryFee;
      }
      if (adminBonus !== undefined) orderToUpdate.adminBonus = adminBonus;
      if (commissionRate !== undefined) orderToUpdate.commissionRate = commissionRate;
      if (scheduledPublishAt !== undefined) orderToUpdate.scheduledPublishAt = scheduledPublishAt ? new Date(scheduledPublishAt) : null;
      if (batchedDeliveries !== undefined) orderToUpdate.batchedDeliveries = batchedDeliveries;
      if (autoAssignNearest !== undefined) orderToUpdate.autoAssignNearest = isAutoAssignMode;

      // Cập nhật các phí phát sinh chuyên sâu cho Siêu App
      if (bulkyFee !== undefined || packageDescription !== undefined) {
        if (!orderToUpdate.packageDetails) orderToUpdate.packageDetails = {};
        if (bulkyFee !== undefined) orderToUpdate.packageDetails.bulkyFee = bulkyFee;
        if (packageDescription !== undefined) orderToUpdate.packageDetails.description = packageDescription;
      }
      if (surcharge !== undefined) {
        if (!orderToUpdate.rideDetails) orderToUpdate.rideDetails = {};
        orderToUpdate.rideDetails.surcharge = surcharge;
      }
      if (vehicleClass !== undefined) {
        if (!orderToUpdate.rideDetails) orderToUpdate.rideDetails = {};
        orderToUpdate.rideDetails.vehicleClass = vehicleClass;
      }

      // Tài chính Nạp rút
      if (bankName !== undefined || bankAccount !== undefined || bankAccountName !== undefined || transactionAmount !== undefined) {
        if (!orderToUpdate.financialDetails) orderToUpdate.financialDetails = {};
        if (bankName !== undefined) orderToUpdate.financialDetails.bankName = bankName;
        if (bankAccount !== undefined) orderToUpdate.financialDetails.bankAccount = bankAccount;
        if (bankAccountName !== undefined) orderToUpdate.financialDetails.bankAccountName = bankAccountName;
        if (transactionAmount !== undefined) orderToUpdate.financialDetails.transactionAmount = transactionAmount;
      }

      // 3. XỬ LÝ KIỂM TRA BẮN ĐƠN MẠNH BẠO TỪ ADMIN (KHÔNG VƯỢT TƯỜNG LỬA CHẶN NỢ)
      let didAdminForceAssign = false;
      let forceAssignedDriverFcm = null;
      if (forceAssignDriverId && forceAssignDriverId !== orderToUpdate.assignedTo?.toString()) {
        const Driver = require('../models/Driver');

        const driver = await Driver.findById(forceAssignDriverId);
        if (!driver || driver.status !== 'active') {
          return res.status(400).json({ success: false, message: 'Tài xế không hợp lệ hoặc đã bị khóa.' });
        }

        // Kiểm tra công nợ (dùng hàm chung — chỉ chặn nợ CŨ, bỏ qua nợ hôm nay)
        const debtCheck = await checkDriverDebtBlock(forceAssignDriverId);
        if (debtCheck.blocked) {
          return res.status(400).json({
            success: false,
            message: `Tài xế này đang MẮC NỢ CŨ CHƯA THANH TOÁN (${debtCheck.details.oldDebtDate}). Hệ thống đã chặn gán đơn!`
          });
        }

        // Qua ải, được phép chốt đơn cho Tài Xế này
        orderToUpdate.assignedTo = forceAssignDriverId;
        orderToUpdate.pendingAssignTo = [];
        orderToUpdate.autoAssignNearest = false;

        // Bắt buộc chuyển Order sang Đã nhận (Bất kể DRAFT hay PENDING)
        if (['DRAFT', 'PENDING'].includes(orderToUpdate.status)) {
          orderToUpdate.status = 'ACCEPTED';
          orderToUpdate.acceptedAt = new Date();
        }

        didAdminForceAssign = true;
        forceAssignedDriverFcm = driver.fcmToken;
        await Driver.findByIdAndUpdate(forceAssignDriverId, {
          idleSince: new Date(),
          idleWarningLevel: 0,
          idleWarningSentAt: null,
          idleConfirmedAt: null,
          idleLockedUntil: null,
          idleOfflineAt: null,
          idleAccumulatedMs: 0
        });
      }

      // Nếu chuẩn bị phát đơn PENDING và bật chế độ Gán đơn tự động Fulltime 1km -> Quét trước khi save để tránh lộ đơn treo
      let eligibleFulltime = null;
      if (
        shouldDispatchOrder &&
        !didAdminForceAssign &&
        orderToUpdate.autoAssignNearest &&
        orderToUpdate.pickupCoordinates?.lat != null &&
        orderToUpdate.pickupCoordinates?.lng != null
      ) {
        eligibleFulltime = await findEligibleFulltimeDriver({
          pickupLat: orderToUpdate.pickupCoordinates.lat,
          pickupLng: orderToUpdate.pickupCoordinates.lng,
          radiusKm: 1.0,
          commissionRate: orderToUpdate.commissionRate !== undefined ? orderToUpdate.commissionRate : null
        });
        orderToUpdate.pendingAssignTo = eligibleFulltime ? [eligibleFulltime._id] : [];
      }

      await orderToUpdate.save();

      // Load gắp thông tin tài xế để socket và giao diện Admin hiển thị chuẩn chữ ngay tức thì
      if (orderToUpdate.assignedTo) {
        await orderToUpdate.populate('assignedTo', 'name phone driverCode vehicleType licensePlate avatar');
      }

      // Customer price changes use the durable order notification worker.
      // 4. PHÁT SÓNG SOCKET THEO TRẠNG THÁI SAU KHI LƯU
      if (req.io) {
        const payload = typeof orderToUpdate.toObject === 'function' ? orderToUpdate.toObject({ virtuals: true }) : orderToUpdate;
        const { emitNewOrder, emitOrderAccepted, emitToDriver } = require('../sockets/index');

        if (didAdminForceAssign) {
          emitOrderAccepted(req.io, payload);
          req.io.to(`driver_${forceAssignDriverId.toString()}`).emit('force_assigned', payload);
          
          if (forceAssignedDriverFcm) {
            const { sendMultipleNotifications } = require('../utils/notification');
            const feeResponse = payload.deliveryFee ? `${payload.deliveryFee.toLocaleString('vi-VN')}đ` : 'Thỏa thuận';
            let msgBody = payload.driverReminder ? `⚠️ ${payload.driverReminder}\n` : '';
            msgBody += `📍 Đón: ${payload.pickupAddress}\n💵 Phí: ${feeResponse}`;
            await sendMultipleNotifications([forceAssignedDriverFcm], '🎯 TỔNG ĐÀI ĐIỀU PHỐI ĐƠN CHO MÌNH!', msgBody, { url: `/order/${payload._id}`, orderId: payload._id.toString() }).catch(e => console.log('Push lỗi', e));
          }
        } else if (shouldDispatchOrder) {
          if (orderToUpdate.autoAssignNearest) {
            await autoAssignOrBroadcastOrder(req.io, payload, [], true, eligibleFulltime);
          } else {
            emitNewOrder(req.io, payload, true); // true = isSilentAdmin (Treo lại đơn không báo hú Admin)
          }
          req.io.to('admins').emit('order_updated', payload);
        } else {
          // Bắn socket thông thường cho Admin
          req.io.to('admins').emit('order_updated', payload);
          
          // Bắn order_updated cho Driver để App Tài Xế lọc lại đơn nếu chiết khấu (commissionRate) thay đổi
          if (payload.status === 'PENDING') {
            const isExclusiveAssigned = Array.isArray(payload.pendingAssignTo) && payload.pendingAssignTo.length > 0;
            req.io.to('drivers').emit('order_updated', {
              ...payload,
              autoAssignNearest: isExclusiveAssigned ? Boolean(payload.autoAssignNearest) : false,
              serverTime: Date.now()
            });
          }
        }

        // Emit tới Khách hàng/Shop đã tạo đơn
        if (payload.customerId) {
          const creatorId = payload.customerId._id || payload.customerId;
          req.io.to(`customer_${creatorId.toString()}`).emit('order_updated', payload);
          req.io.to(`shop_${creatorId.toString()}`).emit('order_updated', payload);
        }

        // Emit tới Tài xế nhận đơn (nếu có)
        if (payload.assignedTo) {
          const driverId = payload.assignedTo._id || payload.assignedTo;
          emitToDriver(req.io, driverId.toString(), 'order_updated', payload);
        }
      }

      res.status(200).json({
        success: true,
        message: 'Cập nhật đơn hàng thành công',
        data: orderToUpdate
      });
    } catch (error) {
      if(error.status) return res.status(error.status).json({success:false,message:error.message});
      console.error('Error updateOrder:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi sửa đơn hàng' });
    }
  },

  // POST /api/orders/:id/accept - Tài xế nhận đơn
  acceptOrder: async (req, res) => {
    try {
      const { id } = req.params;

      const origin = req.headers['origin'] || req.headers['referer'] || '';
      const isWeb = origin.includes('aloshipp.com') || origin.includes('vercel.app') || req.headers['x-device-platform'] === 'web';

      const [driver, appVersionConfig, debtCheck, activeOrdersCount, existingOrder] = await Promise.all([
        Driver.findById(req.driver._id).select('walletDebt status appVersion idleLockedUntil idleWarningLevel driverType').lean(),
        !isWeb ? Config.findOne({ key: 'APP_VERSION_CONFIG' }).lean() : Promise.resolve(null),
        checkDriverDebtBlock(req.driver._id),
        Order.countDocuments({
          assignedTo: req.driver._id,
          status: { $in: ['ACCEPTED', 'PICKED_UP', 'DELIVERING'] }
        }),
        Order.findOne({ _id: id, status: 'PENDING' }).lean()
      ]);

      if (!driver || driver.status !== 'active') {
        return res.status(200).json({ success: false, message: 'Tài khoản đã bị khóa hoặc không tồn tại' });
      }

      if (driver.idleLockedUntil && new Date(driver.idleLockedUntil) > new Date()) {
        const level = driver.idleWarningLevel || 2;
        return res.status(200).json({
          success: false,
          message: level >= 3
            ? 'Tài khoản đang bị tạm khóa 12 tiếng do treo app không nhận đơn!'
            : 'Tài khoản đang bị tạm khóa 15 phút do treo app không nhận đơn!'
        });
      }

      if (!isWeb && appVersionConfig?.value?.driverApp?.minVersion) {
        if (isAppVersionLower(driver.appVersion, appVersionConfig.value.driverApp.minVersion)) {
          return res.status(200).json({ 
            success: false, 
            message: 'Vui lòng cập nhật ứng dụng lên phiên bản mới nhất trên CH Play / App Store để tiếp tục nhận đơn!' 
          });
        }
      }

      // Kiểm tra công nợ (dùng hàm chung — chỉ chặn nợ CŨ, bỏ qua nợ hôm nay)
      if (debtCheck.blocked) {
        return res.status(200).json({
          success: false,
          message: debtCheck.message || 'Bạn chưa thanh toán công nợ'
        });
      }

      // KIỂM TRA SỐ LƯỢNG ĐƠN HÀNG ĐANG THỰC HIỆN
      if (activeOrdersCount >= 3) {
        return res.status(200).json({
          success: false,
          message: 'hiện tại bạn đang có 3 đơn hàng hãy đảm bảo thời gian giao hàng'
        });
      }

      // Lấy Order kiểm tra pendingAssignTo trước khi update
      if (!existingOrder) {
        return res.status(400).json({ success: false, message: 'Đơn hàng đã được nhận bởi tài xế khác hoặc không tồn tại' });
      }
      
      if (existingOrder.pendingAssignTo && existingOrder.pendingAssignTo.length > 0) {
        // Kiểm tra xem req.driver._id có nằm trong mảng pendingAssignTo không
        const isDriverInGroup = existingOrder.pendingAssignTo.some(id => id.toString() === req.driver._id.toString());
        if (!isDriverInGroup) {
          return res.status(400).json({ success: false, message: 'Đơn hàng đang chờ nhóm tài xế khác phản hồi, vui lòng thử lại sau' });
        }
      }

      // Race condition prevention: chỉ update nếu status vẫn là PENDING
      // KIỂM TRA BẢO MẬT: ĐƠN TREO BẮT BUỘC ĐỢI ĐỦ 10S ĐẾM NGƯỢC ĐỒNG ĐỀU CHO TẤT CẢ TÀI XẾ (CẢ FULLTIME VÀ PART-TIME)
      // Chỉ khi đơn đang ở trạng thái ĐƠN ƯU TIÊN (đang gán riêng trong pendingAssignTo / isVipAssigning) thì tài xế được gán mới nhận ngay 0s
      const isPriorityAssignedOrder =
        Boolean(existingOrder.isVipAssigning) ||
        (Array.isArray(existingOrder.pendingAssignTo) && existingOrder.pendingAssignTo.length > 0);
      const timeSinceUpdate = Date.now() - new Date(existingOrder.updatedAt || existingOrder.createdAt).getTime();
      if (!isPriorityAssignedOrder && timeSinceUpdate < 9500) { // Cho phép chênh lệch ping mạng 500ms
        return res.status(400).json({ success: false, message: 'Thao tác quá nhanh, vui lòng đợi hết 10 giây đếm ngược!' });
      }

      const order = await Order.findOneAndUpdate(
        { _id: id, status: 'PENDING' },
        {
          status: 'ACCEPTED',
          assignedTo: req.driver._id,
          pendingAssignTo: null, // Xóa pendingAssignTo
          acceptedAt: new Date()
        },
        { new: true }
      ).populate('assignedTo', 'name phone driverCode vehicleType licensePlate avatar currentLocation');

      if (!order) {
        return res.status(400).json({
          success: false,
          message: 'Đơn hàng đã được nhận bởi tài xế khác hoặc không tồn tại'
        });
      }

      // Update driver stats & reset trạng thái cảnh báo treo app
      const now = new Date();
      await Driver.findByIdAndUpdate(req.driver._id, {
        $inc: { 'stats.totalOrders': 1 },
        $set: {
          idleSince: now,
          idleWarningLevel: 0,
          idleWarningSentAt: null,
          idleConfirmedAt: null,
          idleLockedUntil: null,
          idleOfflineAt: null,
          idleAccumulatedMs: 0,
          lastActive: now
        }
      });

      // Emit socket
      if (req.io) {
        emitOrderAccepted(req.io, order);
      }

      console.log(`[Order] Accepted: ${order._id} by ${req.driver.name}`);

      res.status(200).json({
        success: true,
        message: 'Nhận đơn hàng thành công',
        data: order
      });
    } catch (error) {
      console.error('Error acceptOrder:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server khi nhận đơn hàng'
      });
    }
  },

  // POST /api/orders/:id/nearest-reject - Tài xế từ chối gán đơn gần nhất
  rejectNearestAssignment: async (req, res) => {
    try {
      const { id } = req.params;
      const driverId = req.driver._id;
      
      const order = await Order.findById(id);
      if (!order) return res.status(404).json({ success: false, message: 'Đơn hàng không tồn tại' });
      
      if (order.pendingAssignTo && order.pendingAssignTo.length > 0) {
        const isSingleAssignee = order.pendingAssignTo.length === 1 && order.pendingAssignTo[0].toString() === driverId.toString();

        // Giữ nguyên khóa độc quyền trong DB cho tới khi autoAssignOrBroadcastOrder chuyển sang tài xế Fulltime tiếp theo hoặc mở Đơn treo
        const updatedOrder = await Order.findOneAndUpdate(
          { _id: id, pendingAssignTo: driverId },
          isSingleAssignee
            ? { $addToSet: { rejectedBy: driverId } }
            : {
                $pull: { pendingAssignTo: driverId },
                $addToSet: { rejectedBy: driverId }
              },
          { new: true, timestamps: false }
        );

        if (req.io) {
          req.io.to(`driver_${driverId.toString()}`).emit('order_cancelled', { _id: id.toString() });
        }

        // Nếu tài xế được gán độc quyền vừa từ chối (hoặc nhóm đã từ chối hết) và đơn vẫn đang PENDING
        if (updatedOrder && (isSingleAssignee || updatedOrder.pendingAssignTo.length === 0) && updatedOrder.status === 'PENDING') {
          if (req.io) {
            await autoAssignOrBroadcastOrder(req.io, updatedOrder, updatedOrder.rejectedBy || [], true);
          }
        }
      }
      
      res.status(200).json({ success: true, message: 'Đã từ chối đơn hàng' });
    } catch (error) {
      console.error('Error rejectNearestAssignment:', error);
      res.status(500).json({ success: false, message: 'Lỗi server' });
    }
  },

  // POST /api/orders/:id/pickup - Tài xế đã lấy hàng
  pickedUpOrder: async (req, res) => {
    try {
      const { id } = req.params;
      const nowPickup = new Date();

      const order = await Order.findOneAndUpdate(
        { _id: id, status: 'ACCEPTED', assignedTo: req.driver._id },
        {
          status: 'PICKED_UP',
          pickedUpAt: nowPickup
        },
        { new: true }
      ).populate('assignedTo', 'name phone driverCode vehicleType licensePlate avatar currentLocation');

      if (!order) {
        return res.status(400).json({
          success: false,
          message: 'Đơn hàng không còn hợp lệ (có thể đã bị huỷ hoặc trạng thái đã thay đổi).'
        });
      }

      // Tính thời gian từ lúc Nhận đơn -> Đã lấy hàng (Mốc 15 phút)
      if (order.acceptedAt) {
        const pickupMins = Math.max(0, Math.floor((nowPickup.getTime() - new Date(order.acceptedAt).getTime()) / 60000));
        order.pickupDurationMinutes = pickupMins;
        if (pickupMins >= 15) {
          order.isLatePickup = true;
        }
        await order.save();
      }

      if (req.io) {
        emitOrderPickedUp(req.io, order);
      }

      res.status(200).json({
        success: true,
        message: 'Đã lấy hàng thành công',
        data: order
      });
    } catch (error) {
      console.error('Error pickedUpOrder:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  },

  // POST /api/orders/:id/deliver - Tài xế đang giao
  deliveringOrder: async (req, res) => {
    try {
      const { id } = req.params;

      const order = await Order.findOneAndUpdate(
        { _id: id, status: 'PICKED_UP', assignedTo: req.driver._id },
        {
          status: 'DELIVERING'
        },
        { new: true }
      ).populate('assignedTo', 'name phone driverCode vehicleType licensePlate avatar currentLocation');

      if (!order) {
        return res.status(400).json({
          success: false,
          message: 'Đơn hàng không còn hợp lệ (có thể đã bị huỷ hoặc trạng thái đã thay đổi).'
        });
      }

      if (req.io) {
        emitOrderDelivering(req.io, order);
      }

      res.status(200).json({
        success: true,
        message: 'Đang giao hàng',
        data: order
      });
    } catch (error) {
      console.error('Error deliveringOrder:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  },

  // PUT /api/orders/:id/late-reason - Tài xế cập nhật lý do giao đơn trễ
  updateOrderLateReason: async (req, res) => {
    try {
      const { id } = req.params;
      const { lateReason } = req.body;

      if (!lateReason || !String(lateReason).trim()) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn hoặc nhập lý do giao trễ' });
      }

      const order = await Order.findOneAndUpdate(
        { _id: id, assignedTo: req.driver._id },
        {
          lateReason: String(lateReason).trim(),
          isLateDelivery: true
        },
        { new: true }
      ).populate('assignedTo', 'name phone');

      if (!order) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });
      }

      if (req.io) {
        const payload = typeof order.toObject === 'function' ? order.toObject({ virtuals: true }) : order;
        req.io.to('admins').emit('order_updated', payload);
      }

      res.status(200).json({
        success: true,
        message: 'Đã lưu lý do giao đơn trễ',
        data: order
      });
    } catch (error) {
      console.error('Error updateOrderLateReason:', error);
      res.status(500).json({ success: false, message: 'Lỗi server' });
    }
  },

  // POST /api/orders/:id/complete - Hoàn thành đơn hàng
  completeOrder: async (req, res) => {
    try {
      const proofRequired = req.deliveryProofRequired ?? isDeliveryProofRequired();
      if ((proofRequired && !req.deliveryProof?.photos?.length) || req.deliveryProof?.photos?.length > 2) {
        return res.status(400).json({ success: false, message: 'Vui lòng chụp 1–2 ảnh xác nhận giao hàng trước khi hoàn thành.' });
      }
      const { id } = req.params;
      const { rating, ratingComment, lateReason } = req.body || {};
      const nowCompleted = new Date();

      const order = await Order.findOneAndUpdate(
        { _id: id, status: { $in: completionStatuses(proofRequired) }, assignedTo: req.driver._id },
        {
          status: 'COMPLETED',
          deliveredAt: nowCompleted,
          ...(req.deliveryProof ? { deliveryProof: req.deliveryProof } : {})
        },
        { new: true }
      ).populate('assignedTo', 'name phone driverCode vehicleType licensePlate avatar currentLocation stats');

      if (!order) {
        return res.status(400).json({
          success: false,
          message: 'Không thể hoàn thành đơn hàng này'
        });
      }

      req.proofCommitted = true; // Files are now owned by the order, even if a later side effect fails.

      // Tính thời gian giao hàng từ lúc bấm Đã lấy hàng (pickedUpAt) đến lúc Hoàn thành (deliveredAt) - Mốc 35 phút
      const refPickupTime = order.pickedUpAt || order.acceptedAt;
      if (refPickupTime) {
        const deliveryMins = Math.max(0, Math.floor((nowCompleted.getTime() - new Date(refPickupTime).getTime()) / 60000));
        order.deliveryDurationMinutes = deliveryMins;
        if (deliveryMins > 35) {
          order.isLateDelivery = true;
        }
      }
      if (lateReason && String(lateReason).trim()) {
        order.lateReason = String(lateReason).trim();
      } else if (order.isLateDelivery && !order.lateReason) {
        order.lateReason = 'Giao quá 35 phút (Chưa chọn lý do)';
      }
      await order.save();

      // Update driver stats
      const driver = await Driver.findById(req.driver._id);
      const { syncDriverWeeklyStats, getTierConfig } = require('../utils/weekHelper');

      // LOGIC CỘNG CÔNG NỢ TỰ ĐỘNG KHI HOÀN THÀNH ĐƠN
      // Tiền nợ = Tổng Phí Giao Hàng * Phần Trăm Chiết Khấu Hiện Tại Của Tài Xế
      const deliveryFee = order.deliveryFee || 0;
      const commissionRate = order.commissionRate != null ? order.commissionRate : (driver?.commissionRate || 15);
      const debtAmount = Math.round(deliveryFee * (commissionRate / 100));

      if (debtAmount > 0) {
        // Lưu Lịch sử Giao Dịch + Cộng walletDebt NGAY SÁT NHAU (tránh lệch dữ liệu)
        const todayStr = getTodayVN();
        const debtTx = new DebtTransaction({
          driverId: driver._id,
          orderId: order._id,
          type: 'FEE_DEDUCTION',
          amount: debtAmount,
          description: `Thu chiết khấu ${commissionRate}% đơn hàng ${order.orderCode} (Phí ship: ${deliveryFee}đ)`,
          targetDate: todayStr
        });
        await debtTx.save();
        // $inc walletDebt ngay sau khi lưu DebtTransaction thành công
        await Driver.findByIdAndUpdate(req.driver._id, { $inc: { walletDebt: debtAmount } });
        console.log(`[DEBT ADD] Tài xế ${driver.name} (${driver._id}): +${debtAmount}đ cho đơn ${order.orderCode}. Ngày: ${todayStr}`);
      }

      // Nếu đơn hàng có tiền thưởng, cộng ngay vào Ví
      const adminBonus = order.adminBonus || 0;
      // walletDebt đã được $inc ở trên rồi, KHÔNG inc lại ở đây
      let walletInc = { 'stats.completedOrders': 1 };

      const WalletTransaction = require('../models/WalletTransaction');

      if (adminBonus > 0) {
        walletInc.walletBalance = adminBonus;

        const walletTx = new WalletTransaction({
          driverId: driver._id,
          type: 'DEPOSIT', // 'DEPOSIT' dùng chung cho Nạp Tiền / Thưởng
          amount: adminBonus,
          status: 'SUCCESS',
          description: `Thưởng nóng từ đơn ${order.orderCode} hoàn thành`
        });
        await walletTx.save();
      }

      // ==========================================
      // LOGIC THƯỞNG MỐC ĐƠN HẰNG NGÀY (DAILY KPI) - MÚI GIỜ VIỆT NAM (UTC+7)
      // ==========================================
      const todayStrVN = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }); // Format: "YYYY-MM-DD"

      // Chuyển đổi "YYYY-MM-DD" của VN thành Range thời gian chuẩn UTC để query chuẩn xác MongoDB 
      const startOfDayUTC = new Date(`${todayStrVN}T00:00:00.000+07:00`);
      const endOfDayUTC = new Date(`${todayStrVN}T23:59:59.999+07:00`);

      // Đếm số đơn đã hoàn thành TỪ 0H SÁNG ĐẾN 23H59 THEO GIỜ VIỆT NAM
      const todayCompletedCount = await Order.countDocuments({
        status: 'COMPLETED',
        assignedTo: req.driver._id,
        deliveredAt: { $gte: startOfDayUTC, $lte: endOfDayUTC }
      });

      let milestoneBonus = 0;
      let milestoneDesc = '';
      if (todayCompletedCount >= 17 && todayCompletedCount < 25) {
        milestoneBonus = 1000;
        milestoneDesc = `Thưởng đạt KPI (đơn thứ ${todayCompletedCount})`;
      } else if (todayCompletedCount >= 25) {
        milestoneBonus = 2000;
        milestoneDesc = `Thưởng KPI cày cuốc (đơn thứ ${todayCompletedCount})`;
      }

      if (milestoneBonus > 0) {
        if (!walletInc.walletBalance) walletInc.walletBalance = 0;
        walletInc.walletBalance += milestoneBonus;

        const bonusTx = new WalletTransaction({
          driverId: driver._id,
          type: 'BONUS',
          amount: milestoneBonus,
          status: 'SUCCESS',
          description: milestoneDesc
        });
        await bonusTx.save();

        // Cập nhật mức thưởng KPI vào chính đơn hàng này
        order.kpiBonus = milestoneBonus;
        await order.save();
      }

      const oldTier = driver?.driverTier || 1;
      const tierConfig = await syncDriverWeeklyStats(driver);
      const newTier = tierConfig ? tierConfig.tier : (driver?.driverTier || 1);

      const driverSetFields = {
        idleSince: nowCompleted,
        idleWarningLevel: 0,
        idleWarningSentAt: null,
        idleConfirmedAt: null,
        idleLockedUntil: null,
        idleOfflineAt: null,
        idleAccumulatedMs: 0,
        lastActive: nowCompleted,
        weeklyPoints: driver.weeklyPoints,
        driverTier: newTier,
        currentWeek: driver.currentWeek
      };

      // Nếu tính năng cấp bậc được bật và không bị admin khóa cố định thì tự động cập nhật chiết khấu theo cấp bậc mới
      const { ENABLE_TIER_SYSTEM } = require('../utils/weekHelper');
      if (ENABLE_TIER_SYSTEM && !driver?.isCustomCommission && tierConfig) {
        driverSetFields.commissionRate = tierConfig.commissionRate;
      }

      await Driver.findByIdAndUpdate(req.driver._id, {
        $inc: walletInc,
        $set: driverSetFields
      });

      // Nếu được nâng cấp bậc tuần và tính năng đang bật, gửi sự kiện chúc mừng qua Socket
      if (ENABLE_TIER_SYSTEM && newTier > oldTier && req.io) {
        req.io.to(`driver_${req.driver._id}`).emit('driver_tier_upgraded', {
          oldTier,
          newTier,
          tierName: tierConfig.tierName,
          commissionRate: driver?.isCustomCommission ? driver.commissionRate : tierConfig.commissionRate,
          weeklyPoints: currentWeeklyPoints,
          message: `🎉 Chúc mừng bạn đã thăng lên ${tierConfig.tierName}! Chiết khấu của bạn là ${driver?.isCustomCommission ? driver.commissionRate : tierConfig.commissionRate}%.`
        });
      }

      // Rating from customer
      if (rating && rating >= 1 && rating <= 5) {
        order.rating = rating;
        await order.save();

        const driver = await Driver.findById(req.driver._id);
        const newTotal = driver.stats.totalRatingCount + 1;
        const newRating = ((driver.stats.rating * driver.stats.totalRatingCount) + rating) / newTotal;
        await Driver.findByIdAndUpdate(req.driver._id, {
          'stats.rating': Math.round(newRating * 10) / 10,
          'stats.totalRatingCount': newTotal
        });
      }

      if (req.io) {
        emitOrderCompleted(req.io, order);
      }

      // Tăng số lượng đã bán (soldCount) cho món ăn nếu là đơn ALOFOOD
      if (order.serviceType === 'ALOFOOD' && order.alofoodDetails && order.alofoodDetails.cartItems) {
        const MenuItem = require('../models/MenuItem');
        for (const item of order.alofoodDetails.cartItems) {
          if (item.menuItemId) {
            await MenuItem.findByIdAndUpdate(item.menuItemId, { $inc: { soldCount: item.quantity } });
          }
        }
      }

      console.log(`[Order] Completed: ${order._id}`);

      res.status(200).json({
        success: true,
        message: 'Hoàn thành đơn hàng thành công',
        data: order
      });
    } catch (error) {
      console.error('Error completeOrder:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server khi hoàn thành đơn hàng'
      });
    }
  },

  // POST /api/orders/:id/cancel - Hủy đơn hàng
  cancelOrder: async (req, res) => {
    try {
      const { id } = req.params;
      const { reason } = req.body;

      if (req.driver) {
        return res.status(403).json({ success: false, message: 'Tài xế không có quyền tự ý hủy đơn. Vui lòng liên hệ tổng đài.' });
      }

      if (req.customer) {
        const order = await Order.findOneAndUpdate(
          { _id: id, customerId: req.customer._id, status: { $in: ['PENDING', 'DRAFT', 'WAITING_SHOP'] } },
          {
            status: 'CANCELLED',
            cancelledAt: new Date(),
            cancelReason: reason || 'Khách hàng đổi ý'
          },
          { new: true }
        );
      if (order) await refundOrderDebtIfAny(order._id);

        if (!order) {
          return res.status(400).json({ success: false, message: 'Không thể hủy! Đơn có thể đã được Tài xế nhận.' });
        }

        if (req.io) {
          const { emitOrderCancelled } = require('../sockets/index');
          emitOrderCancelled(req.io, order);
        }
        return res.status(200).json({ success: true, message: 'Hủy đơn thành công', data: order });
      }

      // VỚI ADMIN: HỦY CHẾT TRƠN ĐƠN HÀNG (CANCELLED)
      const order = await Order.findOneAndUpdate(
        { _id: id, status: { $in: ['PENDING', 'ACCEPTED', 'PICKED_UP', 'DELIVERING', 'WAITING_SHOP'] } },
        {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledBy: req.admin._id,
          cancelReason: reason || 'Hủy bởi admin'
        },
        { new: true }
      ).populate('assignedTo', 'name phone driverCode vehicleType licensePlate avatar');
      if (order) await refundOrderDebtIfAny(order._id);

      if (!order) {
        return res.status(400).json({ success: false, message: 'Không thể hủy đơn hàng này' });
      }

      if (req.io) {
        const { emitOrderCancelled } = require('../sockets/index');
        emitOrderCancelled(req.io, order);
      }

      res.status(200).json({
        success: true,
        message: 'Hủy đơn hàng thành công',
        data: order
      });
    } catch (error) {
      console.error('Error cancelOrder:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server khi hủy đơn hàng'
      });
    }
  },

  // POST /api/orders/:id/confirm - Khách hàng xác nhận đơn hàng sau khi có báo giá
  confirmCustomerOrder: async (req, res) => {
    try {
      const { id } = req.params;

      if (!req.customer) {
        return res.status(403).json({ success: false, message: 'Chỉ khách hàng mới có thể xác nhận đơn.' });
      }

      const order = await Order.findOneAndUpdate(
        { _id: id, customerId: req.customer._id, status: 'DRAFT', adminReviewed: true },
        { status: 'PENDING' },
        { new: true }
      );

      if (!order) {
        return res.status(400).json({ success: false, message: 'Không thể xác nhận! Đơn hàng không tồn tại hoặc đã được xử lý.' });
      }

      if (req.io) {
        const { emitNewOrder } = require('../sockets/index');
        const payload = typeof order.toObject === 'function' ? order.toObject({ virtuals: true }) : order;
        // Phát sự kiện cho Admin và Driver (isSilentAdmin = true để không hú còi rốngng)
        emitNewOrder(req.io, payload, true);
        req.io.to('admins').emit('order_updated', payload);
        
        // Cập nhật lại cho khách
        const creatorId = payload.customerId._id || payload.customerId;
        req.io.to(`customer_${creatorId.toString()}`).emit('order_updated', payload);
        req.io.to(`shop_${creatorId.toString()}`).emit('order_updated', payload);
      }

      res.status(200).json({
        success: true,
        message: 'Xác nhận đơn hàng thành công, đang tìm tài xế!',
        data: order
      });
    } catch (error) {
      console.error('Error confirmCustomerOrder:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server khi xác nhận đơn hàng'
      });
    }
  },

  // DELETE /api/orders/:id - Xóa đơn hàng (Admin)
  deleteOrder: async (req, res) => {
    try {
      const { id } = req.params;

      const order = await Order.findByIdAndDelete(id);
      if (order) await refundOrderDebtIfAny(order._id);

      if (!order) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy đơn hàng'
        });
      }

      if (req.io) {
        req.io.emit('order_deleted_event', id);
        req.io.emit('refresh_orders_data');
      }

      res.status(200).json({
        success: true,
        message: 'Xóa đơn hàng thành công'
      });
    } catch (error) {
      console.error('Error deleteOrder:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server khi xóa đơn hàng'
      });
    }
  },

  // GET /api/orders/stats/dashboard - Thống kê dashboard (Admin)
  getDashboardStats: async (req, res) => {
    try {
      const { date, weekOffset } = req.query;

      // Đầu ngày theo giờ Việt Nam
      let startOfToday;
      if (date) {
        startOfToday = new Date(`${date}T00:00:00+07:00`);
      } else {
        startOfToday = startOfTodayVietnam();
      }

      const endOfToday = new Date(startOfToday);
      endOfToday.setHours(23, 59, 59, 999);

      // Đơn hoàn thành / doanh thu "trong ngày" = theo thời điểm giao (deliveredAt), không phải ngày tạo đơn
      const completedTodayMatch = {
        status: 'COMPLETED',
        $or: [
          { deliveredAt: { $gte: startOfToday, $lte: endOfToday } },
          { deliveredAt: null, updatedAt: { $gte: startOfToday, $lte: endOfToday } },
        ],
      };
      const cancelledTodayMatch = {
        status: 'CANCELLED',
        $or: [
          { cancelledAt: { $gte: startOfToday, $lte: endOfToday } },
          { cancelledAt: null, updatedAt: { $gte: startOfToday, $lte: endOfToday } },
        ],
      };

      // Đơn tạo "hôm nay" VN
      const todayCreatedQuery = Order.countDocuments({ createdAt: { $gte: startOfToday, $lte: endOfToday } });

      const [
        totalOrders,
        pendingOrders,
        activeOrders,
        completedOrders,
        cancelledOrders,
        totalDrivers,
        activeDrivers,
        // Trong ngày VN
        todayCreated,
        todayCompleted,
        todayCancelled,
        todayRevenue,
      ] = await Promise.all([
        Order.countDocuments(),
        Order.countDocuments({ status: 'PENDING' }),
        Order.countDocuments({ status: { $in: ['ACCEPTED', 'PICKED_UP', 'DELIVERING'] } }),
        Order.countDocuments({ status: 'COMPLETED' }),
        Order.countDocuments({ status: 'CANCELLED' }),
        Driver.countDocuments(),
        Driver.countDocuments({ isOnline: true }),
        todayCreatedQuery,
        Order.countDocuments(completedTodayMatch),
        Order.countDocuments(cancelledTodayMatch),
        Order.aggregate([
          { $match: completedTodayMatch },
          { $group: { _id: null, total: { $sum: '$codAmount' } } },
        ]),
      ]);

      const revenueToday = todayRevenue[0]?.total || 0;

      // Online drivers
      const topDrivers = await Driver.find({ isOnline: true })
        .select('name phone stats driverCode')
        .sort({ 'stats.completedOrders': -1 })
        .lean();

      // Recent orders
      const recentOrders = await Order.find()
        .populate('assignedTo', 'name')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();

      // Xếp hạng tài xế trong tuần (từ Thứ 2)
      const referenceDate = startOfTodayVietnam();
      const dayOfWeek = referenceDate.getDay();
      const offsetDays = Number(weekOffset) || 0;
      const diffToMonday = referenceDate.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1) + (offsetDays * 7);
      
      const startOfWeek = new Date(referenceDate);
      startOfWeek.setDate(diffToMonday);
      startOfWeek.setHours(0, 0, 0, 0);

      const endOfWeek = new Date(startOfWeek);
      endOfWeek.setDate(startOfWeek.getDate() + 6);
      endOfWeek.setHours(23, 59, 59, 999);

      const weeklyDriverOrders = await Order.aggregate([
        { 
          $match: { 
            status: 'COMPLETED',
            $or: [
              { deliveredAt: { $gte: startOfWeek, $lte: endOfWeek } },
              { deliveredAt: null, updatedAt: { $gte: startOfWeek, $lte: endOfWeek } }
            ]
          } 
        },
        { 
          $group: { 
            _id: '$assignedTo', 
            totalOrders: { $sum: 1 }, 
            totalMoney: { $sum: '$deliveryFee' }
          } 
        }
      ]);

      const DriverOnlineSession = require('../models/DriverOnlineSession');
      const { 
        formatOnlineDuration, 
        ensureActiveDriversHaveSession, 
        backfillWeeklyOnlineSessionsFromOrders 
      } = require('../utils/onlineSessionHelper');

      // 1. Đảm bảo các tài xế đang isOnline: true có phiên hoạt động ngay
      await ensureActiveDriversHaveSession();

      // 2. Tự động tái tạo các phiên online từ lịch sử đơn hàng cho các ngày tài xế chạy đơn mà chưa có phiên
      if (weeklyDriverOrders.length > 0) {
        await backfillWeeklyOnlineSessionsFromOrders(startOfWeek, endOfWeek);
      }

      // 3. Lấy tất cả các phiên Online có giao thoa với khoảng thời gian tuần này
      const sessions = await DriverOnlineSession.find({
        startTime: { $lte: endOfWeek },
        $or: [
          { endTime: { $gte: startOfWeek } },
          { endTime: null }
        ]
      }).lean();

      const now = new Date();
      const driverOnlineMap = {};
      for (const s of sessions) {
        if (!s.driverId) continue;
        const dId = s.driverId.toString();
        const sStart = new Date(s.startTime);
        const sEnd = s.endTime ? new Date(s.endTime) : (now < endOfWeek ? now : endOfWeek);
        const effectiveStart = Math.max(sStart.getTime(), startOfWeek.getTime());
        const effectiveEnd = Math.min(sEnd.getTime(), endOfWeek.getTime());

        if (effectiveEnd > effectiveStart) {
          const sec = Math.round((effectiveEnd - effectiveStart) / 1000);
          driverOnlineMap[dId] = (driverOnlineMap[dId] || 0) + sec;
        }
      }

      const orderStatsMap = {};
      for (const stat of weeklyDriverOrders) {
        if (stat._id) {
          orderStatsMap[stat._id.toString()] = {
            totalOrders: stat.totalOrders || 0,
            totalMoney: stat.totalMoney || 0
          };
        }
      }

      // Tập hợp tất cả tài xế có hoàn thành đơn hoặc có online trong tuần
      const allDriverIdsSet = new Set([
        ...Object.keys(orderStatsMap),
        ...Object.keys(driverOnlineMap)
      ]);

      const DriverModel = require('../models/Driver');
      const driversInfo = await DriverModel.find({
        _id: { $in: Array.from(allDriverIdsSet) },
        status: { $ne: 'deleted' }
      }).select('name phone driverCode isOnline driverTier avatar').lean();

      const fullWeeklyStats = driversInfo.map(driverDoc => {
        const dId = driverDoc._id.toString();
        const orderData = orderStatsMap[dId] || { totalOrders: 0, totalMoney: 0 };
        const totalOrders = orderData.totalOrders;
        const totalMoney = orderData.totalMoney;
        const onlineSeconds = driverOnlineMap[dId] || 0;
        const onlineHours = Number((onlineSeconds / 3600).toFixed(2));
        const onlineTimeStr = formatOnlineDuration(onlineSeconds);

        // Tính Điểm Đua Top Tuần theo quy tắc:
        // - 1 đơn hoàn thành = 1 điểm
        // - 30 phút online = 1 điểm (onlineMinutes / 30)
        const onlineMinutes = Math.floor(onlineSeconds / 60);
        const timePoints = Math.floor(onlineMinutes / 30);
        const orderPoints = totalOrders;
        const totalPoints = orderPoints + timePoints;

        // Hiệu suất: Số đơn / giờ online
        let ordersPerHour = 0;
        let efficiencyPercent = 0;

        if (onlineHours > 0) {
          ordersPerHour = Number((totalOrders / onlineHours).toFixed(2));
          efficiencyPercent = Math.min(100, Math.round((totalOrders / (onlineHours * 1.5)) * 100));
        } else {
          ordersPerHour = 0;
          efficiencyPercent = 0;
        }

        return {
          _id: driverDoc,
          totalOrders,
          totalMoney,
          onlineSeconds,
          onlineMinutes,
          onlineHours,
          onlineTimeStr,
          orderPoints,
          timePoints,
          totalPoints,
          ordersPerHour,
          efficiencyPercent
        };
      });

      const sortBy = req.query.sortBy || 'points'; // 'points' | 'orders' | 'online' | 'efficiency'

      fullWeeklyStats.sort((a, b) => {
        if (sortBy === 'orders') {
          if (b.totalOrders !== a.totalOrders) return b.totalOrders - a.totalOrders;
          return b.totalMoney - a.totalMoney;
        }
        if (sortBy === 'online') {
          if (b.onlineSeconds !== a.onlineSeconds) return b.onlineSeconds - a.onlineSeconds;
          return b.totalOrders - a.totalOrders;
        }
        if (sortBy === 'efficiency') {
          if (b.ordersPerHour !== a.ordersPerHour) return b.ordersPerHour - a.ordersPerHour;
          return b.totalOrders - a.totalOrders;
        }
        // Mặc định: Xếp theo Tổng Điểm Đua Top Tuần (Điểm đơn + Điểm thời gian)
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
        if (b.totalOrders !== a.totalOrders) return b.totalOrders - a.totalOrders;
        return b.totalMoney - a.totalMoney;
      });

      const weeklyDriverStats = fullWeeklyStats;

      res.status(200).json({
        success: true,
        data: {
          orders: {
            total: totalOrders,
            pending: pendingOrders,
            active: activeOrders,
            completed: completedOrders,
            cancelled: cancelledOrders
          },
          today: {
            total: todayCreated,
            completed: todayCompleted,
            cancelled: todayCancelled,
            revenue: revenueToday,
          },
          drivers: {
            total: totalDrivers,
            active: activeDrivers
          },
          topDrivers,
          recentOrders,
          weeklyDriverStats,
          weekRange: {
            start: startOfWeek,
            end: endOfWeek
          }
        }
      });
    } catch (error) {
      console.error('Error getDashboardStats:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  },

  // DELETE /api/orders/cleanup - Xoá đơn hàng theo mốc ngày (Admin)
  deleteOldOrders: async (req, res) => {
    try {
      const { startDate, endDate } = req.body;
      
      if (!startDate || !endDate) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn Từ ngày và Đến ngày hợp lệ.' });
      }

      const start = new Date(startDate);
      start.setHours(0, 0, 0, 0);
      
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);

      if (start > end) {
        return res.status(400).json({ success: false, message: 'Từ ngày không thể lớn hơn Đến ngày.' });
      }

      // Chỉ xoá đơn COMPLETED hoặc CANCELLED trong khoảng thời gian đã chọn
      const result = await Order.deleteMany({
        createdAt: { $gte: start, $lte: end },
        status: { $in: ['COMPLETED', 'CANCELLED'] }
      });

      // Recount stats for all drivers
      if (result.deletedCount > 0) {
        const allDrivers = await Driver.find({}, '_id');
        for (const drv of allDrivers) {
          const completed = await Order.countDocuments({ assignedTo: drv._id, status: 'COMPLETED' });
          const cancelled = await Order.countDocuments({ assignedTo: drv._id, status: 'CANCELLED' });
          await Driver.findByIdAndUpdate(drv._id, {
            'stats.completedOrders': completed,
            'stats.cancelledOrders': cancelled
          });
        }
      }

      if (req.io && result.deletedCount > 0) {
        req.io.emit('refresh_orders_data');
      }

      res.status(200).json({
        success: true,
        message: `Đã dọn dẹp thành công ${result.deletedCount} đơn hàng trong khoảng thời gian đã chọn.`,
        deletedCount: result.deletedCount
      });
    } catch (error) {
      console.error('Error deleteOldOrders:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi xoá dữ liệu cũ' });
    }
  },

  // POST /api/orders/bulk-delete - Xoá nhiều đơn hàng (Admin)
  bulkDeleteOrders: async (req, res) => {
    try {
      const { orderIds } = req.body;
      if (!Array.isArray(orderIds) || orderIds.length === 0) {
        return res.status(400).json({ success: false, message: 'Danh sách đơn hàng không hợp lệ' });
      }

      const result = await Order.deleteMany({
        _id: { $in: orderIds }
      });

      // Recount stats for all drivers
      if (result.deletedCount > 0) {
        const allDrivers = await Driver.find({}, '_id');
        for (const drv of allDrivers) {
          const completed = await Order.countDocuments({ assignedTo: drv._id, status: 'COMPLETED' });
          const cancelled = await Order.countDocuments({ assignedTo: drv._id, status: 'CANCELLED' });
          await Driver.findByIdAndUpdate(drv._id, {
            'stats.completedOrders': completed,
            'stats.cancelledOrders': cancelled
          });
        }
      }

      if (req.io) {
        req.io.emit('refresh_orders_data');
      }

      res.status(200).json({
        success: true,
        message: `Đã xóa thành công ${result.deletedCount} đơn hàng.`,
        deletedCount: result.deletedCount
      });
    } catch (error) {
      console.error('Error bulkDeleteOrders:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi xoá nhiều đơn hàng' });
    }
  },

  // POST /api/orders/integration - API mở cho App bán bánh đẩy đơn sang
  createIntegrationOrder: async (req, res) => {
    try {
      const {
        customerName, customerPhone,
        pickupAddress, pickupCoordinates,
        deliveryAddress, deliveryCoordinates,
        items, note, codAmount
      } = req.body;

      if (!pickupCoordinates || !deliveryCoordinates || !pickupCoordinates.lat || !deliveryCoordinates.lat) {
        return res.status(400).json({ success: false, message: 'Thiếu thông tin tọa độ bắt buộc.' });
      }

      // Lấy khoảng cách thực tế từ OSRM
      const distanceKm = await getDrivingDistance(
        pickupCoordinates.lat, pickupCoordinates.lng,
        deliveryCoordinates.lat, deliveryCoordinates.lng
      );

      // Lấy cấu hình tính tiền
      let deliveryFee = 0;
      if (distanceKm > 10.1) {
        deliveryFee = Math.ceil(distanceKm * 5000);
      } else {
        const configDoc = await Config.findOne({ key: 'PRICING_CONFIG' });
        if (configDoc && configDoc.value && Array.isArray(configDoc.value.tiers)) {
          const tiers = configDoc.value.tiers.sort((a, b) => a.maxKm - b.maxKm);
          
          let appliedTier = tiers.find(t => distanceKm <= t.maxKm);
          if (!appliedTier) {
             appliedTier = tiers[tiers.length - 1];
          }

          if (appliedTier.type === 'fixed') {
             deliveryFee = appliedTier.price;
          } else if (appliedTier.type === 'per_km') {
             const prevTierIndex = tiers.indexOf(appliedTier) - 1;
             const prevTier = prevTierIndex >= 0 ? tiers[prevTierIndex] : null;
             
             if (prevTier) {
                const extraKm = Math.max(0, distanceKm - prevTier.maxKm);
                deliveryFee = prevTier.price + Math.ceil(extraKm * appliedTier.price);
             } else {
                deliveryFee = Math.ceil(distanceKm * appliedTier.price);
             }
          }
        } else {
          deliveryFee = 15000;
          if (distanceKm > 2) {
            deliveryFee += Math.ceil((distanceKm - 2) * 5000);
          }
        }
      }

      try {
        const surchargeDoc = await Config.findOne({ key: 'LATE_NIGHT_SURCHARGE_CONFIG' });
        let cfg = { level1: { time: '22:30', amount: 3000 }, level2: { time: '23:30', amount: 5000 }, endTime: '06:00' };
        if (surchargeDoc && surchargeDoc.value) {
          cfg = surchargeDoc.value;
        }

        if (cfg) {
          const parseTime = (timeStr) => {
            if (!timeStr) return null;
            const parts = timeStr.split(':');
            return { h: parseInt(parts[0], 10) || 0, m: parseInt(parts[1], 10) || 0 };
          };
          
          const l1 = parseTime(cfg.level1?.time);
          const l2 = parseTime(cfg.level2?.time);
          const e = parseTime(cfg.endTime);
          
          if (l1 && l2 && e) {
            const vnTime = new Date(new Date().toLocaleString("en-US", {timeZone: "Asia/Ho_Chi_Minh"}));
            const currentTotalMinutes = vnTime.getHours() * 60 + vnTime.getMinutes();
            const l1Total = l1.h * 60 + l1.m;
            const l2Total = l2.h * 60 + l2.m;
            const eTotal = e.h * 60 + e.m;
            const isBetween = (startMins, endMins, current) => {
              if (startMins <= endMins) {
                return current >= startMins && current <= endMins;
              } else {
                return current >= startMins || current <= endMins;
              }
            };
            
            if (isBetween(l2Total, eTotal, currentTotalMinutes)) {
              deliveryFee += (cfg.level2?.amount || 0);
            } else if (isBetween(l1Total, eTotal, currentTotalMinutes)) {
              deliveryFee += (cfg.level1?.amount || 0);
            }
          }
        }
      } catch (err) {}

      // Làm tròn tiền đến hàng nghìn (ví dụ 17500 -> 18000 hoặc giữ nguyên tùy ý, tạm giữ nguyên)
      const surchargeReminder = await getLateNightSurchargeDriverReminder();

      let finalDeliveryFee = deliveryFee || 0;
      let finalExtraSurcharge = 0;
      const surchargeAmount = await getLateNightSurchargeAmount();
      if (surchargeAmount > 0) {
        if (finalDeliveryFee >= surchargeAmount) {
           finalDeliveryFee -= surchargeAmount;
        }
        finalExtraSurcharge += surchargeAmount;
      }

      const order = new Order({
        serviceType: 'GIAO_HANG',
        subServiceType: 'GIAO_BANH',
        customerName: customerName || 'Khách App Bán Bánh',
        bakeryOrderId: req.body.bakeryOrderId || null,
        customerPhone: customerPhone || '',
        pickupAddress: pickupAddress || 'Cửa hàng Bánh',
        deliveryAddress: deliveryAddress || '',
        pickupCoordinates,
        deliveryCoordinates,
        items: items || [],
        note: note || '',
        driverReminder: surchargeReminder || '',
        codAmount: codAmount || 0,
        deliveryFee: finalDeliveryFee, // Phí ship đã trừ surcharge
        extraSurcharge: finalExtraSurcharge,
        status: 'PENDING', // Đã đổi thành PENDING để treo thẳng lên cho tài xế nhận luôn (theo yêu cầu) thay vì chờ Admin
        ipAddress: req.ip
      });

      await order.save();

      // Emit qua socket để báo tài xế & admin
      if (req.io) {
        const payload = typeof order.toObject === 'function' ? order.toObject({ virtuals: true }) : order;
        const { emitNewOrder } = require('../sockets/index');
        emitNewOrder(req.io, payload, false); // false = báo chuông cho Admin
      }

      // Trả về cho App bán bánh
      res.status(201).json({
        success: true,
        message: 'Tạo đơn hàng thành công từ App Bán Bánh',
        data: {
          orderId: order._id,
          orderCode: order.orderCode,
          distanceKm,
          deliveryFee
        }
      });

    } catch (error) {
      console.error('Error createIntegrationOrder:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi tạo đơn integration' });
    }
  },

  // POST /api/orders/integration/:id/cancel
  cancelIntegrationOrder: async (req, res) => {
    try {
      const { id } = req.params;
      
      const order = await Order.findOneAndUpdate(
        { _id: id, status: { $in: ['DRAFT', 'PENDING'] } },
        {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelReason: 'Hủy từ App Bán Bánh'
        },
        { new: true }
      );

      if (!order) {
        return res.status(400).json({ success: false, message: 'Không thể hủy. Đơn hàng có thể đã được tài xế nhận hoặc không tồn tại.' });
      }

      if (req.io) {
        const { emitOrderCancelled } = require('../sockets/index');
        emitOrderCancelled(req.io, order);
      }

      res.status(200).json({ success: true, message: 'Đã hủy đơn bên AloShipp thành công.' });
    } catch (error) {
      console.error('Error cancelIntegrationOrder:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi hủy đơn integration' });
    }
  },

  // POST /api/orders/estimate-fee
  estimateCustomerFee: async (req, res) => {
    try {
      const { pickupCoordinates, deliveryCoordinates, serviceType, subServiceType } = req.body;

      if (serviceType === 'DIEU_PHOI' || !pickupCoordinates || !deliveryCoordinates || !pickupCoordinates.lat || !deliveryCoordinates.lat) {
        return res.status(200).json({ success: true, data: { distanceKm: 0, deliveryFee: null } });
      }

      // Lấy khoảng cách và đường đi thực tế từ Goong
      const { distanceKm, routeLine } = await getDrivingDistance(
        pickupCoordinates.lat, pickupCoordinates.lng,
        deliveryCoordinates.lat, deliveryCoordinates.lng
      );

      // Lấy cấu hình tính tiền
      let deliveryFee = 0;
      const configDoc = await Config.findOne({ key: 'PRICING_CONFIG' });
      
      if (subServiceType === 'XE_OM') {
        const pricePerKm = configDoc?.value?.xeOm?.pricePerKm || 5000;
        deliveryFee = Math.ceil(distanceKm * pricePerKm);
      } else if (subServiceType === 'LAI_HO_XE_MAY') {
        const cfg = configDoc?.value?.laiHoXeMay || { initialKm: 2, initialPrice: 50000, pricePerKm: 10000 };
        if (distanceKm <= cfg.initialKm) {
          deliveryFee = cfg.initialPrice;
        } else {
          deliveryFee = cfg.initialPrice + Math.ceil((distanceKm - cfg.initialKm) * cfg.pricePerKm);
        }
      } else if (subServiceType === 'LAI_HO_OTO') {
        const cfg = configDoc?.value?.laiHoOto || { initialKm: 2, initialPrice: 100000, pricePerKm: 20000 };
        if (distanceKm <= cfg.initialKm) {
          deliveryFee = cfg.initialPrice;
        } else {
          deliveryFee = cfg.initialPrice + Math.ceil((distanceKm - cfg.initialKm) * cfg.pricePerKm);
        }
      } else {
        if (distanceKm > 10.1) {
          deliveryFee = Math.ceil(distanceKm * 5000);
        } else {
          if (configDoc && configDoc.value && Array.isArray(configDoc.value.tiers)) {
            const tiers = configDoc.value.tiers.sort((a, b) => a.maxKm - b.maxKm);
            
            let appliedTier = tiers.find(t => distanceKm <= t.maxKm);
            if (!appliedTier) {
               appliedTier = tiers[tiers.length - 1];
            }

            if (appliedTier.type === 'fixed') {
               deliveryFee = appliedTier.price;
            } else if (appliedTier.type === 'per_km') {
               const prevTierIndex = tiers.indexOf(appliedTier) - 1;
               const prevTier = prevTierIndex >= 0 ? tiers[prevTierIndex] : null;
               
               if (prevTier) {
                  const extraKm = Math.max(0, distanceKm - prevTier.maxKm);
                  deliveryFee = prevTier.price + Math.ceil(extraKm * appliedTier.price);
               } else {
                  deliveryFee = Math.ceil(distanceKm * appliedTier.price);
               }
            }
          } else {
            deliveryFee = 15000;
            if (distanceKm > 2) {
              deliveryFee += Math.ceil((distanceKm - 2) * 5000);
            }
          }
        }
      }

      // Phụ phí giờ khuya (LATE_NIGHT_SURCHARGE_CONFIG)
      let extraSurcharge = 0;
      let surchargeNote = '';
      try {
        const surchargeDoc = await Config.findOne({ key: 'LATE_NIGHT_SURCHARGE_CONFIG' });
        let cfg = { level1: { time: '22:30', amount: 3000 }, level2: { time: '23:30', amount: 5000 }, endTime: '06:00' };
        if (surchargeDoc && surchargeDoc.value) {
          cfg = surchargeDoc.value;
        }
        
        if (cfg) {
          const parseTime = (timeStr) => {
            if (!timeStr) return null;
            const parts = timeStr.split(':');
            return { h: parseInt(parts[0], 10) || 0, m: parseInt(parts[1], 10) || 0 };
          };
          
          const l1 = parseTime(cfg.level1?.time);
          const l2 = parseTime(cfg.level2?.time);
          const e = parseTime(cfg.endTime);
          
          if (l1 && l2 && e) {
            const vnTime = new Date(new Date().toLocaleString("en-US", {timeZone: "Asia/Ho_Chi_Minh"}));
            const currentTotalMinutes = vnTime.getHours() * 60 + vnTime.getMinutes();
            
            const l1Total = l1.h * 60 + l1.m;
            const l2Total = l2.h * 60 + l2.m;
            const eTotal = e.h * 60 + e.m;
            
            // Xử lý trường hợp vượt qua nửa đêm. Ví dụ bắt đầu 23:30, kết thúc 06:00
            // Nghĩa là từ 23:30 -> 23:59 VÀ 00:00 -> 06:00
            const isBetween = (startMins, endMins, current) => {
              if (startMins <= endMins) {
                return current >= startMins && current <= endMins;
              } else {
                return current >= startMins || current <= endMins;
              }
            };
            
            // Phải check mức 2 trước vì nó cao hơn
            if (isBetween(l2Total, eTotal, currentTotalMinutes)) {
              extraSurcharge = (cfg.level2?.amount || 0);
              surchargeNote = `Phụ phí đêm khuya (sau ${cfg.level2?.time})`;
            } else if (isBetween(l1Total, eTotal, currentTotalMinutes)) {
              extraSurcharge = (cfg.level1?.amount || 0);
              surchargeNote = `Phụ phí đêm khuya (sau ${cfg.level1?.time})`;
            }
          }
        }
      } catch (err) {
        console.error('Lỗi tính phụ phí giờ khuya:', err);
      }

      // Đơn MUA_HO luôn cộng thêm 5.000đ phí mua hộ mỗi đơn
      const purchaseFee = serviceType === 'MUA_HO' ? 5000 : 0;
      if (purchaseFee > 0) {
        deliveryFee += purchaseFee;
      }

      // Phụ phí thời tiết mưa (RAIN_SURCHARGE_CONFIG) - Cộng trực tiếp vào tiền ship
      let isRaining = false;
      let rainFee = 0;
      try {
        const rainCfg = await getRainSurchargeConfig();
        if (rainCfg?.isEnabled && Number(rainCfg?.amount) > 0) {
          isRaining = true;
          rainFee = Number(rainCfg.amount);
          deliveryFee += rainFee; // CỘNG TRỰC TIẾP VÀO TIỀN SHIP LUÔN
        }
      } catch (err) {
        console.error('Lỗi tính phụ phí thời tiết mưa:', err);
      }

      res.status(200).json({
        success: true,
        data: {
          distanceKm,
          deliveryFee,
          purchaseFee,
          extraSurcharge,
          surchargeNote,
          isRaining,
          rainFee,
          routeLine
        }
      });

    } catch (error) {
      console.error('Error estimateCustomerFee:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi tính phí' });
    }
  },

  // POST /api/orders/:id/rate-driver - Khách hàng / Shop đánh giá tài xế
  rateDriver: async (req, res) => {
    try {
      const { id } = req.params;
      const { stars, satisfaction, tags, comment } = req.body;

      const order = await Order.findById(id);
      if (!order) {
        return res.status(404).json({ success: false, message: 'Đơn hàng không tồn tại' });
      }

      if (order.status !== 'COMPLETED') {
        return res.status(400).json({ success: false, message: 'Chỉ có thể đánh giá đơn hàng đã hoàn thành' });
      }

      if (order.driverRating && order.driverRating.stars) {
        return res.status(400).json({ success: false, message: 'Đơn hàng này đã được đánh giá rồi' });
      }

      const numStars = Number(stars);
      if (!numStars || numStars < 1 || numStars > 5) {
        return res.status(400).json({ success: false, message: 'Số sao đánh giá phải từ 1 đến 5 sao' });
      }

      const ratingObj = {
        stars: numStars,
        satisfaction: satisfaction || (numStars >= 4 ? 'SATISFIED' : 'UNSATISFIED'),
        tags: Array.isArray(tags) ? tags : [],
        comment: comment ? String(comment).trim() : '',
        ratedAt: new Date(),
        ratedBy: req.customer?._id || req.user?.id || null
      };

      order.rating = numStars;
      order.driverRating = ratingObj;
      await order.save();

      // Cập nhật điểm sao tài xế
      if (order.assignedTo) {
        const Driver = require('../models/Driver');
        const driver = await Driver.findById(order.assignedTo);
        if (driver) {
          if (!driver.stats) {
            driver.stats = { rating: 5, totalRatingCount: 0 };
          }
          const currentCount = driver.stats.totalRatingCount || 0;
          const currentRating = driver.stats.rating || 5;
          const newTotal = currentCount + 1;
          const newRating = Math.round((((currentRating * currentCount) + numStars) / newTotal) * 10) / 10;

          driver.stats.rating = newRating;
          driver.stats.totalRatingCount = newTotal;
          await driver.save();

          if (req.io) {
            req.io.to(`driver_${driver._id}`).emit('new_order_rating', {
              orderId: order._id,
              orderCode: order.orderCode,
              stars: numStars,
              satisfaction: ratingObj.satisfaction,
              tags: ratingObj.tags,
              comment: ratingObj.comment,
              newAverageRating: newRating
            });
          }
        }
      }

      // Cảnh báo Admin nếu đánh giá 1-2 sao hoặc không hài lòng
      if (numStars <= 2 && req.io) {
        req.io.to('admin_room').emit('low_rating_alert', {
          orderId: order._id,
          orderCode: order.orderCode,
          driverId: order.assignedTo,
          stars: numStars,
          tags: ratingObj.tags,
          comment: ratingObj.comment,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          createdAt: new Date()
        });
      }

      res.status(200).json({
        success: true,
        message: 'Cảm ơn bạn đã gửi đánh giá tài xế!',
        data: ratingObj
      });
    } catch (error) {
      console.error('Error rateDriver:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi gửi đánh giá' });
    }
  },
  autoAssignOrBroadcastOrder,
};

module.exports = orderController;
