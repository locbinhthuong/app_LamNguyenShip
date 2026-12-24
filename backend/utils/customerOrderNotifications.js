const mongoose = require('mongoose');
const Notification = require('../models/CustomerOrderNotification');
let socketServer;

// Only customer-visible fields: never expose driver notes, proof photos, income,
// assignment candidates or other internal dispatch/accounting data.
const labels = {
  status: 'trạng thái', assignedTo: 'tài xế', customerId: 'người đặt',
  customerName: 'người đặt', customerPhone: 'liên hệ', pickupPhone: 'liên hệ',
  senderName: 'người gửi', senderPhone: 'liên hệ', receiverName: 'người nhận',
  receiverPhone: 'liên hệ', receiverPhone2: 'liên hệ', pickupAddress: 'điểm lấy',
  deliveryAddress: 'điểm giao', pickupCoordinates: 'vị trí lấy', deliveryCoordinates: 'vị trí giao',
  items: 'hàng hóa', note: 'ghi chú', packageDetails: 'hàng hóa', rideDetails: 'chuyến xe',
  financialDetails: 'dịch vụ', alofoodDetails: 'món ăn', batchedDeliveries: 'các điểm giao',
  serviceType: 'dịch vụ', subServiceType: 'dịch vụ', deliveryFee: 'phí giao hàng',
  codAmount: 'tiền thu hộ', extraSurcharge: 'phụ phí', feePaidBy: 'bên trả phí',
  scheduledTime: 'giờ hẹn', scheduledPublishAt: 'giờ lên đơn', adminReviewed: 'báo giá',
  cancelReason: 'lý do hủy', isLatePickup: 'tiến độ lấy hàng', isLateDelivery: 'tiến độ giao',
  lateReason: 'lý do giao trễ', rating: 'đánh giá', driverRating: 'đánh giá'
};
const id = value => String(value?._id || value || '');
const valueAt = (obj, key) => key.split('.').reduce((value, part) => value?.[part], obj);
const plain = doc => doc?.toObject ? doc.toObject({ depopulate: true, virtuals: false }) : doc;

function makeEvent(order, fields, kind = 'updated') {
  const recipients = [...new Set([id(order.customerId), id(order.alofoodDetails?.shopId)].filter(Boolean))];
  if (!recipients.length) return null;
  const code = `DH${id(order._id).slice(-8).toUpperCase()}`;
  const ride = order.serviceType === 'DAT_XE';
  const statuses = {
    WAITING_SHOP: 'Đang chờ cửa hàng xác nhận', DRAFT: 'Đang chờ báo giá',
    PENDING: 'Đang tìm tài xế', ACCEPTED: 'Tài xế đã nhận đơn',
    PICKED_UP: ride ? 'Tài xế đã đón khách' : 'Tài xế đã lấy hàng',
    DELIVERING: ride ? 'Chuyến xe đang di chuyển' : 'Tài xế đang giao hàng',
    COMPLETED: 'Đơn hàng đã hoàn thành', CANCELLED: 'Đơn hàng đã hủy'
  };
  let message = fields.includes('status') ? statuses[order.status] : '';
  if (kind === 'created') message = `Đã tạo đơn. ${statuses[order.status] || ''}`;
  if (order.status === 'DRAFT' && order.adminReviewed && (fields.includes('adminReviewed') || fields.includes('deliveryFee'))) message = 'Đơn đã có báo giá. Mở đơn để kiểm tra và xác nhận.';
  if (kind === 'deleted') message = 'Đơn hàng đã được quản trị viên xóa.';
  const changed = [...new Set(fields.filter(field => field !== 'status').map(field => labels[field]).filter(Boolean))];
  if (kind === 'updated' && changed.length) message = `${message ? message + '. ' : ''}Cập nhật ${changed.join(', ')}.`;
  return {
    _id: new mongoose.Types.ObjectId(), orderId: order._id, recipients,
    kind, status: order.status, title: `Đơn #${code}`, message: message || 'Thông tin đơn hàng vừa thay đổi.', createdAt: new Date()
  };
}

function emit(event) {
  if (!socketServer) return;
  // Union of rooms prevents sending twice to users joined to both role rooms.
  const rooms = event.recipients.flatMap(user => [`customer_${id(user)}`, `shop_${id(user)}`]);
  const { recipients, ...publicEvent } = event;
  socketServer.to(rooms).emit('customer_order_notification', publicEvent);
}

async function persistEvent(event) {
  const result = await Notification.updateOne({ _id: event._id }, { $setOnInsert: event }, { upsert: true });
  if (result.upsertedCount) emit(event);
}

async function flushOrder(Order, orderId) {
  const order = await Order.findById(orderId).select('+customerNotificationOutbox').lean();
  for (const event of Object.values(order?.customerNotificationOutbox || {})) {
    await persistEvent(event);
    // Raw collection write avoids recursion/touching business timestamps.
    await Order.collection.updateOne({ _id: order._id }, { $unset: { [`customerNotificationOutbox.${event._id}`]: '' } });
  }
  await Order.collection.updateOne({ _id: orderId, customerNotificationOutbox: {} }, { $set: { customerNotificationPending: false } });
}
const logError = error => console.error('[Customer notifications] Pending event will be retried:', error.message);

function orderNotificationPlugin(schema) {
  // Atomic outbox: a committed order change retains its notification even if
  // a process restarts before delivery. Public order APIs do not select it.
  schema.add({ customerNotificationOutbox: { type: mongoose.Schema.Types.Mixed, default: undefined, select: false } });
  schema.add({ customerNotificationPending: { type: Boolean, select: false } });
  schema.index({ customerNotificationPending: 1 });
  for (const format of ['toJSON', 'toObject']) {
    const previous = schema.options[format]?.transform;
    schema.set(format, { ...schema.options[format], transform(doc, result, options) {
      if (previous) result = previous(doc, result, options) || result;
      delete result.customerNotificationOutbox;
      delete result.customerNotificationPending;
      return result;
    } });
  }
  schema.pre('save', function() {
    const fields = Object.keys(labels).filter(field => this.isModified(field));
    if (!this.isNew && !fields.length) return;
    const event = makeEvent(plain(this), fields, this.isNew ? 'created' : 'updated');
    if (!event) return;
    this.$locals.customerEvent = event;
    this.set(`customerNotificationOutbox.${event._id}`, event);
    this.customerNotificationPending = true;
    // The drain changes this flag in MongoDB, not in the in-memory document.
    // A reused document must write true again even when its local value is true.
    this.markModified('customerNotificationPending');
    if (!this.isNew) {
      this.unmarkModified('customerNotificationOutbox');
      this.markModified(`customerNotificationOutbox.${event._id}`);
    }
  });
  schema.post('save', async function(doc) {
    if (!doc.$locals.customerEvent) return;
    try { await flushOrder(doc.constructor, doc._id); } catch (error) { logError(error); }
    delete doc.$locals.customerEvent;
  });
  schema.pre('findOneAndUpdate', async function() {
    const update = this.getUpdate() || {};
    const changes = { ...(update.$set || {}), ...(update.$unset || {}), ...(update.$inc || {}) };
    for (const [key, value] of Object.entries(update)) if (!key.startsWith('$')) changes[key] = value;
    const keys = Object.keys(changes).filter(key => labels[key.split('.')[0]]);
    if (!keys.length) return;
    const before = await this.model.findOne(this.getFilter()).lean();
    if (!before) return;
    const fields = [...new Set(keys.filter(key => update.$inc?.[key] ||
      (Object.hasOwn(update.$unset || {}, key) ? valueAt(before, key) !== undefined : JSON.stringify(valueAt(before, key)) !== JSON.stringify(changes[key])))
      .map(key => key.split('.')[0]))];
    if (!fields.length) return;
    const after = { ...before, ...(update.$set || {}), ...Object.fromEntries(Object.entries(update).filter(([key]) => !key.startsWith('$'))) };
    const event = makeEvent(after, fields);
    if (!event) return;
    this._customerEvent = event;
    this.setUpdate({ ...update, $set: { ...update.$set, [`customerNotificationOutbox.${event._id}`]: event, customerNotificationPending: true } });
  });
  schema.post('findOneAndUpdate', async function(result) {
    if (!result || !this._customerEvent) return;
    try { await flushOrder(this.model, this._customerEvent.orderId); } catch (error) { logError(error); }
  });
  for (const operation of ['findOneAndDelete', 'deleteMany']) {
    schema.pre(operation, async function() {
      const query = this.model.find(this.getFilter());
      if (operation === 'findOneAndDelete') query.limit(1);
      this._deletedOrders = await query.lean();
      for (const order of this._deletedOrders) await flushOrder(this.model, order._id);
    });
    schema.post(operation, async function(result) {
      if (!result || (operation === 'deleteMany' && !result.deletedCount)) return;
      for (const order of this._deletedOrders || []) {
        // Another concurrent delete may already have removed it.
        if (operation === 'deleteMany' && await this.model.exists({ _id: order._id })) continue;
        const event = makeEvent(order, [], 'deleted');
        if (event) { try { await persistEvent(event); } catch (error) { logError(error); } }
      }
    });
  }
}

function startCustomerNotifications(io) {
  socketServer = io;
  let running = false;
  const sweep = async () => {
    if (running) return;
    running = true;
    try {
      const Order = require('../models/Order');
      const cursor = Order.find({ customerNotificationPending: true }).select('_id').cursor();
      for await (const order of cursor) await flushOrder(Order, order._id);
    } catch (error) { logError(error); } finally { running = false; }
  };
  sweep();
  const timer = setInterval(sweep, 30000); timer.unref();
  return () => { clearInterval(timer); socketServer = null; };
}

module.exports = { orderNotificationPlugin, startCustomerNotifications, flushOrder, makeEvent };
