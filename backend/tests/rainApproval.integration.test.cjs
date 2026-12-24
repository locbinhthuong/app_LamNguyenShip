const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const express = require('express');
const jwt = require('jsonwebtoken');

test('rain approval is per reporting driver and linked active order, atomic and idempotent', { timeout: 180000 }, async t => {
  process.env.JWT_SECRET = 'local-rain-approval-secret';
  const notification = require.resolve('../utils/notification');
  require.cache[notification] = { id: notification, filename: notification, loaded: true, exports: { sendNotification: async () => {}, sendMultipleNotifications: async () => {} } };
  let mongo, server;
  t.after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await mongoose.disconnect(); if (mongo) await mongo.stop();
  });
  mongo = await MongoMemoryServer.create({ binary: { downloadDir: path.resolve(__dirname, '../node_modules/.cache/mongodb-memory-server') } });
  const uri = mongo.getUri('rain_approval_test'); assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:/);
  await mongoose.connect(uri);
  const Driver = require('../models/Driver'), Admin = require('../models/Admin'), Order = require('../models/Order'), Report = require('../models/RainReport'), Config = require('../models/Config');
  const driver = await Driver.create({ name: 'Rain owner', phone: '0900000021', password: 'fixture', status: 'active' });
  const other = await Driver.create({ name: 'Dry peer', phone: '0900000022', password: 'fixture', status: 'active' });
  const admin = await Admin.create({ name: 'Admin fixture', phone: '0900000023', password: 'fixture' });
  const token = user => jwt.sign({ id: String(user._id), role: user === admin ? 'admin' : 'driver', tokenVersion: 0 }, process.env.JWT_SECRET);
  const events = [];
  const app = express(); app.use(express.json());
  app.use((req, res, next) => { req.io = { to: room => ({ emit: (event, payload) => events.push({ room, event, payload }) }) }; next(); });
  app.use('/api/drivers', require('../routes/driverRoutes'));
  app.use('/api/config', require('../routes/configRoutes'));
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const makeOrder = extra => Order.create({ customerName: 'Fixture', customerPhone: '0900000024', deliveryFee: 30000, codAmount: 100000, status: 'PICKED_UP', assignedTo: driver._id, ...extra });
  const makeReport = (orders, extra = {}) => Report.create({ driverId: driver._id, driverName: driver.name, driverCode: 'TXRAIN', requestId: randomUUID(), orders: orders.map(order => order._id), photos: [{ id: randomUUID(), bytes: 20 }], count: 1, uploadedAt: new Date(), expiresAt: new Date(Date.now() + 3600000), ...extra });
  const approve = (report, amount = 5000, user = admin) => fetch(`${base}/api/drivers/rain-reports/${report._id}/approve`, { method: 'POST', headers: { Authorization: `Bearer ${token(user)}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ amount }) });
  const receiver = await makeOrder({ feePaidBy: 'RECEIVER' });
  const sender = await makeOrder({ feePaidBy: 'SENDER' });
  const batch = await makeOrder({ serviceType: 'DON_GHEP', batchedDeliveries: [{ fee: 20000, codAmount: 100000, feePaidBy: 'SENDER' }, { fee: 30000, codAmount: 200000, feePaidBy: 'RECEIVER' }] });
  const completed = await makeOrder({ status: 'COMPLETED' });
  const cancelled = await makeOrder({ status: 'CANCELLED' });
  const reassigned = await makeOrder({ assignedTo: other._id });
  const peer = await makeOrder({ assignedTo: other._id });
  const newer = await makeOrder({});
  const pending = await makeOrder({ status: 'PENDING', assignedTo: null });
  const alreadyRain = await makeOrder({ deliveryFee: 35000, isRainSurchargeApplied: true, rainSurchargeAmount: 5000 });
  const report = await makeReport([receiver, sender, batch, completed, cancelled, reassigned, alreadyRain]);
  await t.test('authorization and invalid amounts cannot change money', async () => {
    assert.equal((await approve(report, 5000, driver)).status, 403);
    for (const value of [0, -1, 0.5, 1000001, 'abc']) assert.equal((await approve(report, value)).status, 400);
    assert.equal((await Order.findById(receiver._id)).deliveryFee, 30000);
  });
  await t.test('simultaneous approvals add once only to reporting driver linked active orders', async () => {
    const responses = await Promise.all([approve(report), approve(report)]);
    for (const response of responses) assert.equal(response.status, 200, await response.clone().text());
    for (const order of [receiver, sender]) {
      const saved = await Order.findById(order._id); assert.equal(saved.deliveryFee, 35000); assert.equal(saved.rainSurchargeAmount, 5000); assert.equal(String(saved.rainApproval.driverId), String(driver._id));
    }
    for (const order of [completed, cancelled, reassigned, peer, newer, pending]) assert.equal((await Order.findById(order._id)).deliveryFee, 30000);
    assert.equal((await Order.findById(alreadyRain._id)).deliveryFee, 35000);
    assert.equal((await Report.findById(report._id)).approval.appliedOrders.length, 3);
    assert.equal((await Report.findById(report._id)).approval.skippedOrders.length, 4);
    assert.ok(events.filter(event => event.event === 'order_updated').every(event => ['admins', `driver_${driver._id}`].includes(event.room)));
    assert.equal((await approve(report)).status, 200);
    assert.equal((await approve(report, 7000)).status, 409);
    assert.equal((await Order.findById(receiver._id)).deliveryFee, 35000);
    const overlap = await makeReport([receiver]); assert.equal((await approve(overlap)).status, 200);
    assert.equal((await Order.findById(receiver._id)).deliveryFee, 35000);
  });
  await t.test('cash collection respects shop/customer payer and batch total remains consistent after save', async () => {
    const { orderSettlement } = await import('../../shared/orderSettlement.mjs');
    const a = orderSettlement((await Order.findById(receiver._id)).toObject());
    const b = orderSettlement((await Order.findById(sender._id)).toObject());
    assert.equal(a.customerAmount, 135000); assert.equal(a.shopAmount, 100000);
    assert.equal(b.customerAmount, 100000); assert.equal(b.shopAmount, 65000);
    const batched = await Order.findById(batch._id);
    assert.equal(batched.deliveryFee, 55000); assert.deepEqual(batched.batchedDeliveries.map(stop => stop.fee), [22500, 32500]);
    assert.equal(orderSettlement(batched.toObject()).shippingFee, 55000);
    await batched.save(); assert.equal((await Order.findById(batch._id)).deliveryFee, 55000);
    batched.assignedTo = other._id; await batched.save();
    assert.equal(batched.deliveryFee, 50000); assert.equal(batched.rainSurchargeAmount, 0);
    assert.deepEqual(batched.batchedDeliveries.map(stop => stop.fee), [20000, 30000]);
    assert.equal(batched.rainApproval?.reportId, undefined);
    const recalled = await Order.findById(receiver._id); recalled.status = 'PENDING'; recalled.assignedTo = null; await recalled.save();
    assert.equal(recalled.deliveryFee, 30000); assert.equal(recalled.isRainSurchargeApplied, false);
  });
  await t.test('expired report cannot be newly approved, completed decisions stay idempotent', async () => {
    const expired = await makeReport([newer], { expiresAt: new Date(Date.now() - 1) });
    assert.equal((await approve(expired)).status, 410); assert.equal((await Order.findById(newer._id)).deliveryFee, 30000);
    await Report.updateOne({ _id: report._id }, { $set: { expiresAt: new Date(Date.now() - 1), deletedAt: new Date(), photos: [] } });
    assert.equal((await approve(report)).status, 200);
    assert.equal((await Order.findById(receiver._id)).deliveryFee, 30000, 'Retry must not reapply after recall');
  });
  await t.test('partial database failure resumes same approval without adding twice', async () => {
    const one = await makeOrder({}), two = await makeOrder({});
    const partial = await makeReport([one, two]);
    const original = Order.findOneAndUpdate;
    Order.findOneAndUpdate = function(query, ...args) { if (String(query._id) === String(two._id)) throw new Error('fixture interrupted'); return original.call(this, query, ...args); };
    try { assert.equal((await approve(partial)).status, 500); } finally { Order.findOneAndUpdate = original; }
    assert.equal((await Order.findById(one._id)).deliveryFee, 35000);
    assert.equal((await Order.findById(two._id)).deliveryFee, 30000);
    assert.equal((await approve(partial)).status, 200);
    assert.equal((await Order.findById(one._id)).deliveryFee, 35000);
    assert.equal((await Order.findById(two._id)).deliveryFee, 35000);
  });
  await t.test('legacy global rain configuration cannot affect all drivers or new quotes', async () => {
    await Config.create({ key: 'RAIN_SURCHARGE_CONFIG', value: { isEnabled: true, amount: 9000 } });
    const controller = require('../controllers/orderController');
    assert.equal((await controller.getRainSurchargeConfig()).isEnabled, false);
    assert.equal(await controller.getRainSurchargeDriverReminder(), '');
    const response = await fetch(base + '/api/config/RAIN_SURCHARGE_CONFIG');
    assert.equal((await response.json()).data.value.isEnabled, false);
    const update = value => fetch(base + '/api/config/RAIN_SURCHARGE_CONFIG', { method: 'PUT', headers: { Authorization: `Bearer ${token(admin)}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ value }) });
    assert.equal((await update({ isEnabled: true, amount: 9000 })).status, 400);
    assert.equal((await update({ isEnabled: false, amount: 5000 })).status, 200);
    assert.equal((await Order.findById(sender._id)).deliveryFee, 35000, 'Config change cannot refund a scoped approval');
    assert.equal((await Order.findById(peer._id)).deliveryFee, 30000);
  });
});
