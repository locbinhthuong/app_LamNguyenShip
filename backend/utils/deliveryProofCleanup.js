const fs = require('node:fs/promises');
const Order = require('../models/Order');
const { ROOT, RETENTION_MS, ID_PATTERN, proofPath, removePhotos } = require('./deliveryProofStorage');
let running = false;

async function cleanupDeliveryProofs(now = new Date()) {
  if (running) return;
  running = true;
  let deleted = 0;
  try {
    // No Mongo TTL index: expiring photos must never delete an order.
    const cursor = Order.find({ 'deliveryProof.expiresAt': { $lte: now }, 'deliveryProof.deletedAt': null }).select('deliveryProof').cursor();
    for await (const order of cursor) {
      try {
        await removePhotos(order.deliveryProof.photos);
        await Order.updateOne({ _id: order._id, 'deliveryProof.expiresAt': order.deliveryProof.expiresAt }, { $set: { 'deliveryProof.photos': [], 'deliveryProof.deletedAt': now } });
        deleted++;
      } catch (error) { console.error('[Delivery proof] Will retry expired order:', String(order._id), error.message); }
    }
    // Files abandoned by a crashed request or a deleted order have no DB owner.
    let entries = [];
    try { entries = await fs.readdir(ROOT, { withFileTypes: true }); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    for (const entry of entries) {
      const id = entry.name.replace(/\.jpg$/, '');
      if (!entry.isFile() || !entry.name.endsWith('.jpg') || !ID_PATTERN.test(id)) continue;
      try {
        const age = now.getTime() - (await fs.stat(proofPath(id))).mtimeMs;
        if (age < 60 * 60 * 1000) continue; // Never race an in-flight completion.
        const expired = age >= RETENTION_MS;
        if (expired || !(await Order.exists({ 'deliveryProof.photos.id': id }))) await removePhotos([{ id }]);
      } catch (error) { if (error.code !== 'ENOENT') console.error('[Delivery proof] Will retry orphan:', error.message); }
    }
    return { deleted };
  } finally { running = false; }
}

function startDeliveryProofCleanup() {
  const run = () => cleanupDeliveryProofs().catch(error => console.error('[Delivery proof] Cleanup failed:', error.message));
  run();
  const timer = setInterval(run, 60 * 1000);
  timer.unref();
  return timer;
}
module.exports = { cleanupDeliveryProofs, startDeliveryProofCleanup };
