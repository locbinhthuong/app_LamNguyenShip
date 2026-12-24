const multer = require('multer');
const fs = require('node:fs/promises');
const Driver = require('../models/Driver');
const Order = require('../models/Order');
const RainReport = require('../models/RainReport');
const Config = require('../models/Config');
const storage = require('../utils/rainProofStorage');
const ACTIVE = ['ACCEPTED', 'PICKED_UP', 'DELIVERING'];
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 2, fileSize: storage.MAX_FILE_BYTES, fields: 0, parts: 3 } }).array('photos', 2);

function publicReport(report) {
  const data = report.toObject ? report.toObject() : report;
  const expired = !!data.deletedAt || new Date(data.expiresAt).getTime() <= Date.now();
  return { ...data, reportId: String(data._id), reportedAt: data.uploadedAt, expired, photos: expired ? [] : data.photos };
}

async function reportRain(req, res) {
  let proof, lockAt, committed = false;
  try {
    const requestId = req.get('X-Request-Id');
    if (!storage.ID_PATTERN.test(requestId || '')) return res.status(400).json({ success: false, message: 'Vui lòng cập nhật ứng dụng để chụp ảnh báo mưa.' });
    const key = { driverId: req.driver._id, requestId };
    const existing = await RainReport.findOne(key);
    if (existing) return res.json({ success: true, data: publicReport(existing), message: 'Báo mưa này đã được gửi.' });
    if (req.driver.lastRainReportAt && Date.now() - req.driver.lastRainReportAt.getTime() < 180000) {
      return res.status(429).json({ success: false, message: 'Bạn vừa gửi báo mưa. Vui lòng chờ 3 phút trước khi báo tiếp.' });
    }
    const ownedActive = { assignedTo: req.driver._id, status: { $in: ACTIVE } };
    if (!(await Order.exists(ownedActive))) return res.status(409).json({ success: false, message: 'Chỉ báo mưa khi bạn có đơn đang nhận hoặc đang giao.' });
    await new Promise((resolve, reject) => upload(req, res, error => error ? reject(error) : resolve()));
    proof = await storage.storePhotos(req.files);
    // Recheck after receiving bytes: the driver may have completed or lost the order meanwhile.
    const orders = await Order.find(ownedActive).select('_id orderCode').lean();
    if (!orders.length) return res.status(409).json({ success: false, message: 'Bạn không còn đơn đang chạy. Chưa gửi báo mưa.' });
    lockAt = new Date();
    proof.uploadedAt = lockAt;
    proof.expiresAt = storage.nextVietnamMidnight(lockAt);
    const lock = await Driver.findOneAndUpdate({ _id: req.driver._id, $or: [
      { lastRainReportAt: { $exists: false } }, { lastRainReportAt: null },
      { lastRainReportAt: { $lte: new Date(lockAt.getTime() - 180000) } }
    ] }, { $set: { lastRainReportAt: lockAt } });
    if (!lock) {
      lockAt = null;
      const retry = await RainReport.findOne(key);
      if (retry) return res.json({ success: true, data: publicReport(retry) });
      return res.status(429).json({ success: false, message: 'Bạn vừa gửi báo mưa. Vui lòng chờ 3 phút trước khi báo tiếp.' });
    }
    const driver = req.driver;
    const report = await RainReport.create({ ...key, ...proof, driverName: driver.name, driverPhone: driver.phone,
      driverCode: driver.driverCode || 'TX', orders: orders.map(order => order._id), orderCodes: orders.map(order => order.orderCode || String(order._id).slice(-8)) });
    committed = true;
    // Notification errors cannot turn a durable report into a failed upload.
    const payload = publicReport(report);
    try {
      const config = await Config.findOne({ key: 'RAIN_SURCHARGE_CONFIG' });
      payload.isAlreadyEnabled = false;
      payload.approvalMode = 'PER_REPORT';
      payload.suggestedAmount = Number(config?.value?.amount) || 5000;
      req.io?.to('admins').emit('driver_reported_rain', payload);
      const Admin = require('../models/Admin');
      const admins = await Admin.find({ fcmToken: { $exists: true, $ne: null } }).select('fcmToken');
      const tokens = admins.map(admin => admin.fcmToken).filter(Boolean);
      if (tokens.length) await require('../utils/notification').sendMultipleNotifications(tokens, '🌧️ TÀI XẾ BÁO TRỜI MƯA!',
        `${driver.name} vừa gửi ${proof.count} ảnh báo mưa cho ${orders.length} đơn đang chạy. Mở admin để xem ảnh.`,
        { type: 'RAIN_REPORT', driverId: String(driver._id), reportId: String(report._id) });
    } catch (error) { console.error('[Rain report] Notification failed:', error.message); }
    return res.json({ success: true, data: payload, message: 'Đã gửi ảnh báo mưa cho admin và lưu vào các đơn đang chạy.' });
  } catch (error) {
    const status = error instanceof multer.MulterError ? 400 : error.status || 500;
    if (status >= 500) console.error('[Rain report]', error.message);
    return res.status(status).json({ success: false, message: error instanceof multer.MulterError ? 'Chỉ gửi 1–2 ảnh, mỗi ảnh tối đa 5 MB.' : status < 500 ? error.message : 'Chưa xác nhận được báo mưa. Vui lòng thử lại.' });
  } finally {
    if (proof && !committed) {
      try {
        // Lost acknowledgement of a DB write must not erase committed photos.
        if (!(await RainReport.exists({ 'photos.id': { $in: proof.photos.map(photo => photo.id) } }))) {
          await storage.removePhotos(proof.photos);
          if (lockAt) await Driver.updateOne({ _id: req.driver._id, lastRainReportAt: lockAt }, { $unset: { lastRainReportAt: 1 } });
        }
      } catch (error) { console.error('[Rain report] Defer cleanup:', error.message); }
    }
  }
}

async function listForOrder(req, res) {
  try {
    const query = { _id: req.params.id };
    if (req.user.role === 'driver') query.assignedTo = req.driver._id;
    if (!(await Order.exists(query))) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn.' });
    const reports = await RainReport.find({ orders: req.params.id }).sort({ uploadedAt: -1 }).lean();
    res.set('Cache-Control', 'private, no-store').json({ success: true, data: reports.map(publicReport) });
  } catch (error) { res.status(error.name === 'CastError' ? 400 : 500).json({ success: false, message: 'Không tải được báo mưa.' }); }
}

async function listToday(req, res) {
  try {
    const start = new Date(storage.nextVietnamMidnight(new Date()).getTime() - 86400000);
    const reports = await RainReport.find({ uploadedAt: { $gte: start } }).sort({ uploadedAt: -1 }).limit(200).lean();
    res.set('Cache-Control', 'private, no-store').json({ success: true, data: reports.map(publicReport) });
  } catch { res.status(500).json({ success: false, message: 'Không tải được báo mưa trong ngày.' }); }
}

async function getReport(req, res) {
  try {
    const report = await RainReport.findById(req.params.reportId);
    if (!report) return res.status(404).json({ success: false, message: 'Không tìm thấy báo mưa.' });
    res.set('Cache-Control', 'private, no-store').json({ success: true, data: publicReport(report) });
  } catch (error) { res.status(error.name === 'CastError' ? 400 : 500).json({ success: false, message: 'Không tải được báo mưa.' }); }
}

async function getPhoto(req, res) {
  try {
    const report = await RainReport.findById(req.params.reportId);
    if (!report) return res.status(404).json({ success: false, message: 'Không tìm thấy báo mưa.' });
    if (publicReport(report).expired) return res.status(410).json({ success: false, message: 'Ảnh báo mưa đã hết hạn khi sang ngày mới.' });
    if (!report.photos.some(photo => photo.id === req.params.photoId)) return res.status(404).json({ success: false, message: 'Không tìm thấy ảnh.' });
    const bytes = await fs.readFile(storage.proofPath(req.params.photoId));
    res.set({ 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' }).type('jpeg').send(bytes);
  } catch (error) { res.status(error.code === 'ENOENT' ? 404 : error.name === 'CastError' ? 400 : 500).json({ success: false, message: 'Không tải được ảnh báo mưa.' }); }
}
module.exports = { reportRain, listForOrder, listToday, getReport, getPhoto };
