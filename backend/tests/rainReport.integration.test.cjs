// Local throwaway Mongo only. Never load .env or call production notifications.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const express = require('express');
const jwt = require('jsonwebtoken');
const sharp = require('sharp');

test('rain report ownership, upload, notification, idempotency and Vietnam midnight deletion', { timeout: 180000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aloshipp-rain-test-'));
  process.env.RAIN_PROOF_DIR = path.join(root, 'rain');
  process.env.ORDER_PROOF_DIR = path.join(root, 'delivery');
  process.env.JWT_SECRET = 'local-rain-test-secret';
  let mongo, server;
  const pushes = [];
  const notification = require.resolve('../utils/notification');
  require.cache[notification] = { id: notification, filename: notification, loaded: true, exports: {
    sendNotification: async () => {}, sendMultipleNotifications: async (...args) => pushes.push(args)
  } };
  t.after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await mongoose.disconnect();
    if (mongo) await mongo.stop();
    assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep));
    await fs.rm(root, { recursive: true, force: true });
  });
  mongo = await MongoMemoryServer.create({ binary: { downloadDir: path.resolve(__dirname, '../node_modules/.cache/mongodb-memory-server') } });
  const uri = mongo.getUri('rain_test');
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:/);
  await mongoose.connect(uri);
  const Driver = require('../models/Driver'), Admin = require('../models/Admin'), Order = require('../models/Order'), Report = require('../models/RainReport');
  const storage = require('../utils/rainProofStorage');
  const deliveryStorage = require('../utils/deliveryProofStorage');
  const { cleanupRainProofs } = require('../utils/rainProofCleanup');
  const driver = await Driver.create({ name: 'Rain fixture', phone: '0900000010', password: 'fixture', status: 'active' });
  const other = await Driver.create({ name: 'Other fixture', phone: '0900000011', password: 'fixture', status: 'active' });
  const admin = await Admin.create({ name: 'Admin fixture', phone: '0900000012', password: 'fixture', fcmToken: 'fixture-fcm-token' });
  const token = user => jwt.sign({ id: String(user._id), role: user === admin ? 'admin' : 'driver', tokenVersion: 0 }, process.env.JWT_SECRET);
  const events = [];
  const app = express(); app.use(express.json());
  app.use((req, res, next) => { req.io = { to: room => ({ emit: (event, payload) => events.push({ room, event, payload }) }) }; next(); });
  app.use('/api/drivers', require('../routes/driverRoutes'));
  app.use('/api/orders', require('../routes/orderRoutes'));
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jpg = await sharp({ create: { width: 1800, height: 1200, channels: 3, background: '#8899aa' } }).jpeg().toBuffer();
  const send = (files = [jpg], user = driver, id = randomUUID()) => {
    const body = new FormData();
    files.forEach(file => body.append('photos', new Blob([file], { type: 'image/jpeg' }), 'rain.jpg'));
    return fetch(base + '/api/drivers/rain-reports', { method: 'POST', headers: { Authorization: `Bearer ${token(user)}`, 'X-Request-Id': id }, body });
  };
  const get = (url, user = admin) => fetch(base + url, { headers: { Authorization: `Bearer ${token(user)}` } });
  const makeOrder = (extra = {}) => Order.create({ customerName: 'Fixture', customerPhone: '0900000013', assignedTo: driver._id, status: 'ACCEPTED', deliveryFee: 30000, ...extra });
  await t.test('unauthenticated, admin, old client, and no active order rejected', async () => {
    assert.equal((await fetch(base + '/api/drivers/rain-reports', { method: 'POST' })).status, 401);
    assert.equal((await send([jpg], admin)).status, 403);
    assert.equal((await send([jpg], driver, 'invalid')).status, 400);
    assert.equal((await send()).status, 409);
    await makeOrder({ status: 'COMPLETED' });
    await makeOrder({ assignedTo: other._id });
    assert.equal((await send()).status, 409);
  });
  const first = await makeOrder(), second = await makeOrder({ status: 'PICKED_UP' }), third = await makeOrder({ status: 'DELIVERING' });
  await t.test('reject missing, third, oversized and non-image file; no report or cooldown created', async () => {
    for (const files of [[], [jpg, jpg, jpg], [Buffer.alloc(storage.MAX_FILE_BYTES + 1)], [jpg, Buffer.from('not a photo')]]) {
      const response = await send(files);
      assert.equal(response.status, 400, await response.text());
    }
    assert.equal(await Report.countDocuments(), 0);
    assert.equal((await Driver.findById(driver._id)).lastRainReportAt, undefined);
    assert.equal(events.length, 0);
  });
  let report;
  const requestId = randomUUID();
  await t.test('two compressed photos linked to all three active orders, admin event includes evidence, retry is idempotent', async () => {
    const response = await send([jpg, jpg], driver, requestId);
    assert.equal(response.status, 200, await response.clone().text());
    report = (await response.json()).data;
    assert.equal(report.photos.length, 2);
    assert.deepEqual(report.orders.sort(), [first, second, third].map(order => String(order._id)).sort());
    assert.equal(report.expiresAt, storage.nextVietnamMidnight(new Date(report.uploadedAt)).toISOString());
    assert.equal(events.length, 1); assert.equal(events[0].event, 'driver_reported_rain');
    assert.equal(events[0].payload.reportId, report.reportId); assert.equal(events[0].payload.photos.length, 2);
    assert.equal(pushes.length, 1); assert.equal(pushes[0][3].reportId, report.reportId);
    assert.equal((await send([jpg], driver, requestId)).status, 200);
    assert.equal(await Report.countDocuments(), 1); assert.equal(events.length, 1);
    assert.equal((await send()).status, 429);
    assert.equal((await fs.readdir(storage.ROOT)).length, 2, 'Rejected upload does not leak files');
    assert.equal((await Order.findById(first._id)).deliveryFee, 30000, 'Reporting must not alter fees or order state');
  });
  await t.test('only authorized admin reads private photos; order history available to owner; today inbox persists', async () => {
    const url = `/api/drivers/rain-reports/${report.reportId}/photos/${report.photos[0].id}`;
    assert.equal((await fetch(base + url)).status, 401);
    assert.equal((await get(url, other)).status, 403);
    assert.equal((await get(url, driver)).status, 403);
    const image = await get(url); assert.equal(image.status, 200); assert.match(image.headers.get('cache-control'), /no-store/);
    const metadata = await sharp(Buffer.from(await image.arrayBuffer())).metadata(); assert.equal(metadata.width, 1600);
    assert.equal((await get(`/api/orders/${first._id}/rain-reports`, other)).status, 404);
    const linked = await (await get(`/api/orders/${first._id}/rain-reports`, driver)).json(); assert.equal(linked.data[0].reportId, report.reportId);
    assert.equal((await (await get('/api/drivers/rain-reports/today')).json()).data.length, 1);
    assert.equal((await get(`/api/drivers/rain-reports/${report.reportId}/photos/${randomUUID()}`)).status, 404);
  });
  await t.test('Vietnam midnight, including UTC/month/year boundaries; expired reads denied before sweeper', async () => {
    for (const [input, expected] of [['2026-12-31T16:59:59Z', '2026-12-31T17:00:00.000Z'], ['2026-12-31T17:00:00Z', '2027-01-01T17:00:00.000Z'], ['2026-12-24T00:00:00Z', '2026-12-24T17:00:00.000Z']]) assert.equal(storage.nextVietnamMidnight(new Date(input)).toISOString(), expected);
    await Report.updateOne({ _id: report.reportId }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    const result = await (await get(`/api/drivers/rain-reports/${report.reportId}`)).json();
    assert.equal(result.data.expired, true); assert.deepEqual(result.data.photos, []);
    assert.equal((await get(`/api/drivers/rain-reports/${report.reportId}/photos/${report.photos[0].id}`)).status, 410);
    assert.equal((await fs.readdir(storage.ROOT)).length, 2);
  });
  await t.test('physical cleanup removes only expired rain files, keeps orders/metadata/delivery evidence, retries deletion failure', async () => {
    const delivery = await deliveryStorage.storePhotos([{ buffer: jpg }]);
    const live = await storage.storePhotos([{ buffer: jpg }]);
    await Report.create({ driverId: other._id, requestId: randomUUID(), ...live, orders: [first._id] });
    const unlink = fs.unlink;
    fs.unlink = async file => { if (file === storage.proofPath(report.photos[0].id)) throw Object.assign(new Error('fixture locked'), { code: 'EACCES' }); return unlink(file); };
    try { await cleanupRainProofs(); } finally { fs.unlink = unlink; }
    assert.equal((await Report.findById(report.reportId)).deletedAt, undefined);
    await cleanupRainProofs();
    const expired = await Report.findById(report.reportId);
    assert.equal(expired.photos.length, 0); assert.ok(expired.deletedAt); assert.equal(expired.count, 2);
    for (const photo of report.photos) await assert.rejects(fs.access(storage.proofPath(photo.id)));
    await fs.access(storage.proofPath(live.photos[0].id));
    await fs.access(deliveryStorage.proofPath(delivery.photos[0].id));
    assert.equal((await Order.findById(first._id)).status, 'ACCEPTED');
    assert.equal(await Order.countDocuments(), 5);
    const orphan = await storage.storePhotos([{ buffer: jpg }]);
    const old = new Date(Date.now() - 7200000); await fs.utimes(storage.proofPath(orphan.photos[0].id), old, old);
    await cleanupRainProofs(); await assert.rejects(fs.access(storage.proofPath(orphan.photos[0].id)));
  });
  await t.test('one photo accepted; simultaneous retries create one report and notification', async () => {
    const id = randomUUID();
    const beforeCount = await Report.countDocuments();
    const beforeEvents = events.length;
    const responses = await Promise.all([send([jpg], other, id), send([jpg], other, id)]);
    assert.ok(responses.some(response => response.status === 200));
    assert.ok(responses.every(response => [200, 429].includes(response.status)));
    const stored = await Report.findOne({ driverId: other._id, requestId: id });
    assert.equal(stored.count, 1);
    assert.equal(await Report.countDocuments(), beforeCount + 1);
    assert.equal(events.length, beforeEvents + 1);
    assert.equal((await send([jpg], other, id)).status, 200);
    // Response bytes may arrive before the rejected request's finally cleanup.
    const referenced = await Report.find({ deletedAt: null }).lean();
    const expected = referenced.reduce((count, item) => count + item.photos.length, 0);
    for (let attempt = 0; attempt < 20 && (await fs.readdir(storage.ROOT)).length !== expected; attempt++) await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal((await fs.readdir(storage.ROOT)).length, expected);
  });
});
