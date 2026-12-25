const VoucherUse = require('../models/VoucherUse');
const usedError = () => Object.assign(new Error('Bạn đã dùng mã này hoặc đang đặt đơn với mã này. Mỗi tài khoản chỉ được dùng một lần.'), { status: 409 });
const keyFor = (customerId, code) => `${customerId}:${code}`;
let indexReady;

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
    await VoucherUse.deleteOne({ _id: key, orderId: use.orderId, state: 'PENDING', createdAt: use.createdAt });
  } else if (use) throw usedError();
  if (await Order.exists({ customerId, 'voucher.code': code })) throw usedError();
}

async function saveWithVoucher(order, code, user) {
  if (!code) return order.save();
  await require('./vouchers').attachVoucher(order, code, user);
  await order.validate();
  await prepareIndex();
  const normalized = order.voucher.code;
  const key = keyFor(user._id, normalized);
  order.voucherUseKey = key;
  try {
    await VoucherUse.create({ _id: key, customerId: user._id, code: normalized, orderId: order._id });
  } catch (error) { if (error.code === 11000) throw usedError(); throw error; }
  try {
    await order.save();
  } catch (error) {
    // Only release when a read confirms no committed order. An uncertain DB
    // failure keeps the reservation until recovery, rather than granting twice.
    try {
      if (!await require('../models/Order').exists({ voucherUseKey: key })) {
        await VoucherUse.deleteOne({ _id: key, orderId: order._id, state: 'PENDING' });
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

module.exports = { unavailableCodes, unavailableCodesForCode, assertAvailable, saveWithVoucher };
