const multer = require('multer');
const fs = require('node:fs/promises');
const Order = require('../models/Order');
const { isDeliveryProofRequired, completionStatuses } = require('../utils/deliveryProofPolicy');
const { MAX_PHOTOS, MAX_FILE_BYTES, proofPath, storePhotos, removePhotos } = require('../utils/deliveryProofStorage');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: MAX_PHOTOS, fileSize: MAX_FILE_BYTES, fields: 3, fieldSize: 2048, parts: 5 },
}).array('photos', MAX_PHOTOS);

// Authentication runs before parsing multipart, and ownership before accepting bytes.
function completeWithPhotos(completeOrder) {
  return async (req, res) => {
    let proof;
    try {
      const order = await Order.findOne({ _id: req.params.id, assignedTo: req.driver._id });
      if (!order) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn được giao cho bạn.' });
      if (order.status === 'COMPLETED') return res.json({ success: true, data: order, message: 'Đơn đã hoàn thành.' });
      req.deliveryProofRequired = isDeliveryProofRequired();
      if (!completionStatuses(req.deliveryProofRequired).includes(order.status)) return res.status(409).json({ success: false, message: 'Cần xác nhận đã lấy hàng trước khi hoàn thành.' });
      await new Promise((resolve, reject) => upload(req, res, error => error ? reject(error) : resolve()));
      if (req.files?.length || req.deliveryProofRequired) {
        proof = await storePhotos(req.files);
        req.deliveryProof = proof;
      }
      await completeOrder(req, res);
    } catch (error) {
      const status = error instanceof multer.MulterError ? 400 : error.name === 'CastError' ? 400 : error.status || 500;
      if (!res.headersSent) res.status(status).json({ success: false, message: error instanceof multer.MulterError ? 'Chỉ gửi 1–2 ảnh, mỗi ảnh tối đa 5 MB.' : status < 500 ? error.message : 'Không lưu được ảnh. Đơn chưa hoàn thành, vui lòng thử lại.' });
      if (status === 500) console.error('[Delivery proof]', error.message);
    } finally {
      if (proof && !req.proofCommitted) {
        // A lost DB response can hide a successful write. Never delete evidence
        // until the database confirms these file IDs have no owner.
        try {
          const referenced = await Order.exists({ 'deliveryProof.photos.id': { $in: proof.photos.map(photo => photo.id) } });
          if (!referenced) await removePhotos(proof.photos);
        } catch (error) { console.error('[Delivery proof] Defer orphan cleanup:', error.message); }
      }
    }
  };
}

async function authorizedOrder(req) {
  const query = { _id: req.params.id };
  if (req.user.role === 'driver') query.assignedTo = req.driver._id;
  return Order.findOne(query).select('deliveryProof status orderCode assignedTo');
}

async function listPhotos(req, res) {
  try {
    const order = await authorizedOrder(req);
    if (!order) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng.' });
    const proof = order.deliveryProof;
    const expired = Boolean(proof?.expiresAt && new Date(proof.expiresAt).getTime() <= Date.now());
    res.set('Cache-Control', 'private, no-store');
    res.json({ success: true, data: {
      count: proof?.count || 0, uploadedAt: proof?.uploadedAt || null, expiresAt: proof?.expiresAt || null,
      expired, deletedAt: proof?.deletedAt || null,
      photos: expired || proof?.deletedAt ? [] : (proof?.photos || []).map(photo => ({ id: photo.id, bytes: photo.bytes })),
    } });
  } catch (error) { res.status(error.name === 'CastError' ? 400 : 500).json({ success: false, message: 'Không tải được thông tin ảnh.' }); }
}

async function getPhoto(req, res) {
  try {
    const order = await authorizedOrder(req);
    const proof = order?.deliveryProof;
    if (!order) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng.' });
    if (proof?.deletedAt || (proof?.expiresAt && new Date(proof.expiresAt).getTime() <= Date.now())) return res.status(410).json({ success: false, message: 'Ảnh đã hết hạn lưu 3 ngày.' });
    if (!proof?.photos?.some(photo => photo.id === req.params.photoId)) return res.status(404).json({ success: false, message: 'Không tìm thấy ảnh.' });
    const bytes = await fs.readFile(proofPath(req.params.photoId));
    res.set({ 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' });
    res.type('jpeg').send(bytes);
  } catch (error) { res.status(error.code === 'ENOENT' ? 404 : error.name === 'CastError' ? 400 : 500).json({ success: false, message: 'Không tải được ảnh giao hàng.' }); }
}

module.exports = { completeWithPhotos, listPhotos, getPhoto };
