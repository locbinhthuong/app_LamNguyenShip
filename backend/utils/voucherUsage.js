const VoucherUse = require('../models/VoucherUse');
const usedError = () => Object.assign(new Error('Bạn đã dùng mã này hoặc đang đặt đơn với mã này. Mỗi tài khoản chỉ được dùng một lần.'), { status: 409 });
const keyFor = (customerId, code) => `${customerId}:${code}`;
let indexReady;

const exhaustedError = () => Object.assign(new Error('Voucher đã hết lượt sử dụng.'), { status: 409 });

async function releaseGlobalUse(code) {
  await require('../models/Voucher').updateOne({ code, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } });
}

async function reconcileExpiredReservations(code) {
  const Order = require('../models/Order');
  const cutoff = new Date(Date.now() - 10 * 60 * 1000);
  const stale = await VoucherUse.find({ code, state: 'PENDING', createdAt: { $lt: cutoff } }).lean();
  for (const use of stale) {
    const existing = await Order.exists({ $or: [{ _id: use.orderId }, { customerId: use.customerId, 'voucher.code': code }] });
    if (existing) {
      await VoucherUse.updateOne({ _id: use._id, orderId: use.orderId, state: 'PENDING' }, { $set: { state: 'USED' } });
      continue;
    }
    const removed = await VoucherUse.deleteOne({ _id: use._id, orderId: use.orderId, state: 'PENDING', createdAt: use.createdAt });
    if (removed.deletedCount) await releaseGlobalUse(code);
  }
}

async function reserveGlobalUse(code) {
  await reconcileExpiredReservations(code);
  const Voucher = require('../models/Voucher');
  const reserved = await Voucher.findOneAndUpdate({
    code,
    active: true,
    $or: [
      { usageLimit: 0 },
      { usageLimit: { $exists: false } },
      { $expr: { $lt: [{ $ifNull: ['$usedCount', 0] }, '$usageLimit'] } }
    ]
  }, { $inc: { usedCount: 1 } }, { new: true }).lean();
  if (!reserved) throw exhaustedError();
}

async function countGlobalUses(code) {
  const Order = require('../models/Order');
  const [reservations, legacyOrders] = await Promise.all([
    VoucherUse.countDocuments({ code }),
    Order.countDocuments({ 'voucher.code': code, voucherUseKey: { $exists: false } })
  ]);
  return reservations + legacyOrders;
}

async function countGlobalUsesByCode(codes) {
  if (!codes.length) return new Map();
  const Order = require('../models/Order');
  const [reservations, legacyOrders] = await Promise.all([
    VoucherUse.aggregate([{ $match: { code: { $in: codes } } }, { $group: { _id: '$code', count: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: { 'voucher.code': { $in: codes }, voucherUseKey: { $exists: false } } },
      { $group: { _id: '$voucher.code', count: { $sum: 1 } } }
    ])
  ]);
  const counts = new Map();
  for (const row of [...reservations, ...legacyOrders]) counts.set(row._id, (counts.get(row._id) || 0) + row.count);
  return counts;
}

async function prepareIndex() {
  // Protect against a delayed first writer after recovery of a crashed request.
  if (!indexReady) indexReady = require('../models/Order').collection.createIndex(
    { voucherUseKey: 1 }, { unique: true, partialFilterExpression: { voucherUseKey: { $type: 'string' } }, name: 'voucher_one_use' }
  ).catch(error => { indexReady = null; throw error; });
  return indexReady;
}

async function unavailableCodes(customerId) {
  const Order = require('../models/Order');
  const stale = await VoucherUse.find({ customerId, state: 'PENDING', createdAt: { $lt: new Date(Date.now()-10*60*1000) } }).lean();
  for (const use of stale) {
    try { await assertAvailable(customerId, use.code); }
    catch (error) { if(error.status!==409)throw error; }
  }
  // Include orders created before the single-use feature was deployed.
  const [uses, historical] = await Promise.all([
    VoucherUse.distinct('code', { customerId }),
    Order.distinct('voucher.code', { customerId, 'voucher.code': { $type: 'string' } })
  ]);
  return [...new Set([...uses, ...historical])];
}

async function unavailableCodesForCode(code) {
  const Order = require('../models/Order');
  const [uses, orders] = await Promise.all([
    VoucherUse.distinct('customerId', { code }),
    Order.distinct('customerId', { 'voucher.code': code, customerId: { $ne: null } })
  ]);
  return [...new Set([...uses.map(String), ...orders.map(String)])];
}

async function assertAvailable(customerId, code) {
  const Order = require('../models/Order');
  const key = keyFor(customerId, code);
  const use = await VoucherUse.findById(key).lean();
  if (use?.state === 'PENDING' && Date.now() - new Date(use.createdAt).getTime() > 10 * 60 * 1000) {
    const existing = await Order.exists({ $or: [{ _id: use.orderId }, { customerId, 'voucher.code': code }] });
    if (existing) {
      await VoucherUse.updateOne({ _id: key, orderId: use.orderId }, { $set: { state: 'USED' } });
      throw usedError();
    }
    // CAS only the expired reservation. The unique order index still fences any
    // old in-flight save; a reservation is never blindly expired with a TTL.
    const removed = await VoucherUse.deleteOne({ _id: key, orderId: use.orderId, state: 'PENDING', createdAt: use.createdAt });
    if (removed.deletedCount) await releaseGlobalUse(code);
  } else if (use) throw usedError();
  if (await Order.exists({ customerId, 'voucher.code': code })) throw usedError();
}

async function assertCapacity(code) {
  await reconcileExpiredReservations(code);
  const voucher = await require('../models/Voucher').findOne({ code, active: true }).select('usageLimit usedCount').lean();
  if (!voucher) throw Object.assign(new Error('Mã ưu đãi không còn hoạt động.'), { status: 409 });
  if (Number(voucher.usageLimit || 0) > 0 && Number(voucher.usedCount || 0) >= Number(voucher.usageLimit)) throw exhaustedError();
}

async function saveWithVoucher(order, code, user) {
  if (!code) return order.save();
  await require('./vouchers').attachVoucher(order, code, user);
  await order.validate();
  await prepareIndex();
  const normalized = order.voucher.code;
  const key = keyFor(user._id, normalized);
  order.voucherUseKey = key;
  await reserveGlobalUse(normalized);
  try {
    await VoucherUse.create({ _id: key, customerId: user._id, code: normalized, orderId: order._id });
  } catch (error) {
    if (error.code === 11000) {
      await releaseGlobalUse(normalized);
      throw usedError();
    }
    // If the insert definitely did not persist, return the reserved campaign slot.
    // Keep it reserved when the database result is uncertain so the cap cannot be exceeded.
    try {
      if (!await VoucherUse.exists({ _id: key })) await releaseGlobalUse(normalized);
    } catch (_) { /* An uncertain write keeps its slot until the next recovery. */ }
    throw error;
  }
  try {
    await order.save();
  } catch (error) {
    // Only release when a read confirms no committed order. An uncertain DB
    // failure keeps the reservation until recovery, rather than granting twice.
    try {
      if (!await require('../models/Order').exists({ voucherUseKey: key })) {
        const removed = await VoucherUse.deleteOne({ _id: key, orderId: order._id, state: 'PENDING' });
        if (removed.deletedCount) await releaseGlobalUse(normalized);
      }
    } catch (_) { /* Retry on the next request after the recovery window. */ }
    if (error.code === 11000) throw usedError();
    throw error;
  }
  // A failed bookkeeping write must not turn a successfully created order into
  // an API failure. PENDING also blocks reuse and is reconciled on next access.
  await VoucherUse.updateOne({ _id: key, orderId: order._id }, { $set: { state: 'USED' } })
    .catch(error => console.error('[Voucher usage] Finalize later:', error.message));
  return order;
}

module.exports = { unavailableCodes, unavailableCodesForCode, assertAvailable, assertCapacity, countGlobalUses, countGlobalUsesByCode, saveWithVoucher };
