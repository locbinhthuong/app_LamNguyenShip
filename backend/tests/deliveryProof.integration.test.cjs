// Isolated MongoDB only. No .env, production connection, notification or live API.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const express = require('express');
const jwt = require('jsonwebtoken');
const sharp = require('sharp');

test('delivery evidence API, completion, access and physical expiry', { timeout: 180000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aloshipp-proof-test-'));
  process.env.ORDER_PROOF_DIR = root;
  const previousPolicy = process.env.DELIVERY_PROOF_REQUIRED;
  process.env.DELIVERY_PROOF_REQUIRED = 'true';
  process.env.JWT_SECRET = 'isolated-delivery-proof-fixture-secret';
  const notificationPath = require.resolve('../utils/notification');
  require.cache[notificationPath] = { id: notificationPath, filename: notificationPath, loaded: true, exports: { sendNotification: async () => {}, sendMultipleNotifications: async () => {} } };
  let mongo;
  let server;
  t.after(async () => {
    if (previousPolicy === undefined) delete process.env.DELIVERY_PROOF_REQUIRED;
    else process.env.DELIVERY_PROOF_REQUIRED = previousPolicy;
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await mongoose.disconnect();
    if (mongo) await mongo.stop();
    assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep));
    await fs.rm(root, { recursive: true, force: true });
  });
  mongo = await MongoMemoryServer.create({ binary: { downloadDir: path.resolve(__dirname, '../node_modules/.cache/mongodb-memory-server') } });
  const uri = mongo.getUri('delivery_proof_test');
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:/);
  await mongoose.connect(uri);
  const Order = require('../models/Order');
  const Driver = require('../models/Driver');
  const Admin = require('../models/Admin');
  const Debt = require('../models/DebtTransaction');
  const Wallet = require('../models/WalletTransaction');
  const storage = require('../utils/deliveryProofStorage');
  const { cleanupDeliveryProofs } = require('../utils/deliveryProofCleanup');
  const driver = await Driver.create({ name: 'Local fixture', phone: '0900000000', password: 'fixture-only', status: 'active', commissionRate: 15 });
  const other = await Driver.create({ name: 'Other fixture', phone: '0900000001', password: 'fixture-only', status: 'active' });
  const admin = await Admin.create({ name: 'Admin fixture', phone: '0900000002', password: 'fixture-only' });
  const token = user => jwt.sign({ id: String(user._id), role: user === admin ? 'admin' : 'driver', tokenVersion: 0 }, process.env.JWT_SECRET);
  const app = express();
  app.use(express.json());
  app.use('/api/orders', require('../routes/orderRoutes'));
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}/api/orders`;
  const jpg = await sharp({ create: { width: 1800, height: 1200, channels: 3, background: '#aaaabb' } }).jpeg().toBuffer();
  const png = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#bbccdd' } }).png().toBuffer();
  const makeOrder = (extra = {}) => Order.create({ customerName: 'Fixture', customerPhone: '0900000003', assignedTo: driver._id, status: 'PICKED_UP', pickedUpAt: new Date(), deliveryFee: 30000, adminBonus: 7000, ...extra });
  const send = (order, files = [], user = driver) => {
    const form = new FormData();
    files.forEach(file => form.append('photos', new Blob([file], { type: 'image/jpeg' }), 'capture.jpg'));
    form.append('lateReason', 'Fixture reason');
    return fetch(`${base}/${order._id}/complete`, { method: 'POST', headers: { Authorization: `Bearer ${token(user)}` }, body: form });
  };
  const get = (suffix, user = admin) => fetch(`${base}/${suffix}`, { headers: { Authorization: `Bearer ${token(user)}` } });
  const order = await makeOrder();
  await t.test('reject missing, excess, oversized and forged images without completing', async () => {
    assert.equal((await send(order)).status, 400);
    assert.equal((await send(order, [jpg, jpg, jpg])).status, 400);
    assert.equal((await send(order, [Buffer.alloc(storage.MAX_FILE_BYTES + 1)])).status, 400);
    assert.equal((await send(order, [jpg, Buffer.from('<svg>not a photo</svg>')])).status, 400);
    assert.equal((await Order.findById(order._id)).status, 'PICKED_UP');
    assert.equal(await Debt.countDocuments(), 0);
    assert.deepEqual(await fs.readdir(root), []);
  });
  await t.test('ownership and pickup enforced before upload', async () => {
    assert.equal((await send(order, [jpg], other)).status, 404);
    const accepted = await makeOrder({ status: 'ACCEPTED' });
    assert.equal((await send(accepted, [jpg])).status, 409);
    assert.equal((await fetch(`${base}/${order._id}/complete`, { method: 'POST' })).status, 401);
  });
  let proof;
  await t.test('two photos saved, compressed and linked; retry cannot duplicate debt or reward', async () => {
    const response = await send(order, [jpg, png]);
    assert.equal(response.status, 200, await response.clone().text());
    const saved = await Order.findById(order._id);
    assert.equal(saved.status, 'COMPLETED');
    assert.equal(saved.lateReason, 'Fixture reason');
    proof = saved.deliveryProof;
    assert.equal(proof.count, 2);
    assert.equal(proof.expiresAt - proof.uploadedAt, storage.RETENTION_MS);
    for (const photo of proof.photos) {
      const metadata = await sharp(await fs.readFile(storage.proofPath(photo.id))).metadata();
      assert.equal(metadata.format, 'jpeg');
      assert.ok(metadata.width <= 1600 && metadata.height <= 1600);
      assert.equal(metadata.exif, undefined);
    }
    assert.equal(await Debt.countDocuments({ orderId: order._id }), 1);
    assert.equal((await Driver.findById(driver._id)).walletDebt, 4500);
    assert.equal((await Driver.findById(driver._id)).walletBalance, 7000);
    const walletCount = await Wallet.countDocuments();
    assert.equal((await send(order, [jpg])).status, 200);
    assert.equal(await Debt.countDocuments({ orderId: order._id }), 1);
    assert.equal(await Wallet.countDocuments(), walletCount);
    assert.equal((await fs.readdir(root)).length, 2);
  });
  await t.test('only responsible driver/admin can view; private no-store bytes', async () => {
    assert.equal((await get(`${order._id}/delivery-photos`, other)).status, 404);
    assert.equal((await get(`${order._id}/delivery-photos/${proof.photos[0].id}`, other)).status, 404);
    assert.equal((await get(`${order._id}/delivery-photos`, driver)).status, 200);
    const response = await get(`${order._id}/delivery-photos/${proof.photos[0].id}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.match(response.headers.get('content-type'), /image\/jpeg/);
    assert.throws(() => storage.proofPath('../../outside'), /không hợp lệ/);
  });
  await t.test('expired photos inaccessible before cleanup; physical deletion preserves order/finance', async () => {
    const now = new Date();
    await Order.updateOne({ _id: order._id }, { $set: { 'deliveryProof.expiresAt': new Date(now.getTime() - 1) } });
    assert.equal((await get(`${order._id}/delivery-photos/${proof.photos[0].id}`)).status, 410);
    const info = await (await get(`${order._id}/delivery-photos`)).json();
    assert.equal(info.data.expired, true);
    assert.deepEqual(info.data.photos, []);
    const originalUnlink = fs.unlink;
    fs.unlink = async filename => {
      if (filename === storage.proofPath(proof.photos[0].id)) throw Object.assign(new Error('fixture deletion failure'), { code: 'EACCES' });
      return originalUnlink(filename);
    };
    try { await cleanupDeliveryProofs(now); } finally { fs.unlink = originalUnlink; }
    assert.equal((await Order.findById(order._id)).deliveryProof.deletedAt, undefined, 'Failed deletion keeps metadata for retry');
    assert.equal((await fs.readdir(root)).length, 2);
    await cleanupDeliveryProofs(now);
    await cleanupDeliveryProofs(now); // retry-safe, including already absent files
    assert.deepEqual(await fs.readdir(root), []);
    const saved = await Order.findById(order._id);
    assert.equal(saved.status, 'COMPLETED');
    assert.equal(saved.deliveryProof.count, 2);
    assert.ok(saved.deliveryProof.deletedAt);
    assert.equal(await Debt.countDocuments({ orderId: order._id }), 1);
  });
  await t.test('concurrent completions create one financial settlement and no orphan uploads', async () => {
    const next = await makeOrder();
    const responses = await Promise.all([send(next, [jpg]), send(next, [jpg])]);
    assert.ok(responses.some(response => response.status === 200));
    assert.ok(responses.every(response => [200, 400].includes(response.status)));
    assert.equal(await Debt.countDocuments({ orderId: next._id }), 1);
    assert.equal((await Order.findById(next._id)).deliveryProof.count, 1);
    assert.equal((await fs.readdir(root)).length, 1);
    const orphan = await storage.storePhotos([{ buffer: jpg }]);
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fs.utimes(storage.proofPath(orphan.photos[0].id), old, old);
    await cleanupDeliveryProofs();
    assert.equal((await fs.readdir(root)).length, 1);
    // Simulate a server restart after 72 hours: no timer or in-memory state required.
    await cleanupDeliveryProofs(new Date(Date.now() + storage.RETENTION_MS + 1000));
    assert.equal((await fs.readdir(root)).length, 0);
    assert.ok(await Order.exists({ _id: next._id, status: 'COMPLETED' }));
  });
  await t.test('default rollout allows old JSON clients, new photos and one settlement on retry', async () => {
    delete process.env.DELIVERY_PROOF_REQUIRED;
    const legacy = await makeOrder({ status: 'ACCEPTED' });
    const finishLegacy = () => fetch(`${base}/${legacy._id}/complete`, {
      method: 'POST', headers: { Authorization: `Bearer ${token(driver)}`, 'Content-Type': 'application/json', 'X-App-Version': '1.8.37' },
      body: JSON.stringify({ lateReason: 'Legacy client' }),
    });
    assert.equal((await finishLegacy()).status, 200);
    assert.equal((await finishLegacy()).status, 200);
    const saved = await Order.findById(legacy._id);
    assert.equal(saved.status, 'COMPLETED');
    assert.equal(saved.lateReason, 'Legacy client');
    assert.equal(saved.deliveryProof?.count, undefined);
    assert.equal(await Debt.countDocuments({ orderId: legacy._id }), 1);
    const modern = await makeOrder();
    assert.equal((await send(modern, [jpg, png])).status, 200);
    assert.equal((await Order.findById(modern._id)).deliveryProof.count, 2);
    const noPhoto = await makeOrder();
    assert.equal((await send(noPhoto)).status, 200);
    const invalid = await makeOrder();
    assert.equal((await send(invalid, [Buffer.from('not an image')])).status, 400);
    assert.equal((await send(invalid, [jpg, jpg, jpg])).status, 400);
    assert.equal((await Order.findById(invalid._id)).status, 'PICKED_UP');
  });
  await t.test('turning enforcement on rejects legacy completion and cannot be disabled by request', async () => {
    process.env.DELIVERY_PROOF_REQUIRED = 'true';
    const legacy = await makeOrder();
    const response = await fetch(`${base}/${legacy._id}/complete`, {
      method: 'POST', headers: { Authorization: `Bearer ${token(driver)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ deliveryProofRequired: false, deliveryProof: { photos: [{ id: 'forged' }] } }),
    });
    assert.equal(response.status, 400);
    assert.equal((await Order.findById(legacy._id)).status, 'PICKED_UP');
    assert.equal(await Debt.countDocuments({ orderId: legacy._id }), 0);
    assert.equal((await send(legacy, [jpg])).status, 200);
    process.env.DELIVERY_PROOF_REQUIRED = 'false';
    assert.equal((await send(await makeOrder())).status, 200);
  });

});
