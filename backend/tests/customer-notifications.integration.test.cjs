const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const express = require('express');
const http = require('node:http');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const jwt = require('jsonwebtoken');

test('customer order history and three-day announcements (isolated DB and sockets)', { timeout: 180000 }, async t => {
  process.env.JWT_SECRET = 'isolated-customer-notifications-test';
  const push = require.resolve('../utils/notification');
  require.cache[push] = { id: push, filename: push, loaded: true, exports: { sendNotification: async () => {}, sendMultipleNotifications: async () => {} } };
  let mongo, io, server, stop;
  const clients = [], files = [];
  t.after(async () => {
    stop?.(); clients.forEach(client => client.disconnect());
    if (io) await new Promise(resolve => io.close(resolve));
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect(); if (mongo) await mongo.stop();
    await Promise.all(files.map(file => fs.rm(file, { force: true })));
  });
  mongo = await MongoMemoryServer.create({ binary: { downloadDir: path.resolve(__dirname, '../node_modules/.cache/mongodb-memory-server') } });
  const uri = mongo.getUri('customer_notifications_test'); assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:/);
  await mongoose.connect(uri);
  const User = require('../models/User'), Order = require('../models/Order'), Notification = require('../models/CustomerOrderNotification');
  const Announcement = require('../models/Announcement'), Admin = require('../models/Admin');
  const service = require('../utils/customerOrderNotifications');
  const lifecycle = require('../utils/announcementLifecycle');
  const users = await User.create([
    { name: 'Customer', phone: '0900000401', password: 'fixture', role: 'CUSTOMER' },
    { name: 'Merchant', phone: '0900000402', password: 'fixture', role: 'SHOP' },
    { name: 'Other customer', phone: '0900000403', password: 'fixture', role: 'CUSTOMER' }
  ]);
  const admin = await Admin.create({ name: 'Admin', phone: '0900000404', password: 'fixture' });
  const token = user => jwt.sign({ id: String(user._id), role: user === admin ? 'admin' : user.role, tokenVersion: 0 }, process.env.JWT_SECRET);
  const app = express(); app.use(express.json());
  server = http.createServer(app); io = new Server(server);
  require('../sockets').setupSocket(io); stop = service.startCustomerNotifications(io);
  app.use((req, res, next) => { req.io = io; next(); });
  app.use('/api/orders', require('../routes/orderRoutes'));
  app.use('/api/announcements', require('../routes/announcementRoutes'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const received = [[], [], []], announcementEvents = [];
  for (let i = 0; i < users.length; i++) {
    const socket = connect(base, { auth: { token: token(users[i]) }, transports: ['websocket'], reconnection: false }); clients.push(socket);
    socket.on('customer_order_notification', event => received[i].push(event));
    socket.on('announcements_changed', event => { if (i === 0) announcementEvents.push(event); });
    await new Promise((resolve, reject) => { socket.once('customer_notifications_ready', resolve); socket.once('connect_error', reject); });
  }
  const request = (url, user = users[0], method = 'GET', data) => fetch(base + url, { method, headers: { Authorization: `Bearer ${token(user)}`, 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
  let order;
  await t.test('creation, every lifecycle step and fees reach only purchaser and merchant once', async () => {
    order = await Order.create({ customerName: 'Customer', customerPhone: '0900000401', customerId: users[0]._id, serviceType: 'ALOFOOD', alofoodDetails: { shopId: users[1]._id }, status: 'WAITING_SHOP' });
    for (const status of ['DRAFT', 'PENDING', 'ACCEPTED', 'PICKED_UP', 'DELIVERING', 'COMPLETED']) {
      order.status = status; await order.save();
    }
    await Order.findByIdAndUpdate(order._id, { $set: { deliveryFee: 25000, feePaidBy: 'SENDER' } }, { new: true });
    const rows = await Notification.find({ orderId: order._id }).sort({ _id: 1 }).lean();
    assert.equal(rows.length, 8); assert.match(rows.at(-1).message, /phí giao hàng.*bên trả phí/);
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.equal(received[0].length, 8); assert.equal(received[1].length, 8); assert.equal(received[2].length, 0);
    assert.equal(received[0][0].recipients, undefined);
    assert.equal(JSON.stringify(order).includes('customerNotificationOutbox'), false);
    assert.equal(order.toObject().customerNotificationOutbox, undefined);
    assert.equal((await Order.findById(order._id).lean()).customerNotificationOutbox, undefined);
  });
  await t.test('internal notes, no-op writes and losing conditional updates do not create notifications', async () => {
    const count = await Notification.countDocuments();
    order = await Order.findById(order._id); await order.save();
    order.driverReminder = 'PRIVATE DISPATCH NOTE'; await order.save();
    await Order.findByIdAndUpdate(order._id, { $set: { deliveryFee: 25000 } });
    const lost = await Order.findOneAndUpdate({ _id: order._id, status: 'PENDING' }, { $set: { status: 'ACCEPTED' } }, { new: true });
    assert.equal(lost, null); assert.equal(await Notification.countDocuments(), count);
    assert.equal(JSON.stringify(await Notification.find().lean()).includes('PRIVATE'), false);
  });
  await t.test('committed outbox survives temporary persistence failure and concurrent saves, retries once', async () => {
    const reused = await Order.findById(order._id);
    reused.note = 'first successful change'; await reused.save();
    const original = Notification.updateOne;
    Notification.updateOne = () => Promise.reject(new Error('simulated notification DB outage'));
    try {
      reused.note = 'same document during outage'; await reused.save();
      const a = await Order.findById(order._id), b = await Order.findById(order._id);
      a.note = 'changed note'; b.receiverName = 'changed receiver';
      await Promise.all([a.save(), b.save()]);
      await Order.findByIdAndUpdate(order._id, { $set: { deliveryAddress: 'new destination' } });
      const pending = await Order.findById(order._id).select('+customerNotificationOutbox').lean();
      assert.equal(Object.keys(pending.customerNotificationOutbox).length, 4);
      assert.equal(await Order.countDocuments({ _id: order._id, customerNotificationPending: true }), 1);
    } finally { Notification.updateOne = original; }
    const before = await Notification.countDocuments();
    await service.flushOrder(Order, order._id); await service.flushOrder(Order, order._id);
    assert.equal(await Notification.countDocuments(), before + 4);
    assert.deepEqual((await Order.findById(order._id).select('+customerNotificationOutbox').lean()).customerNotificationOutbox, {});
  });
  await t.test('authenticated pagination, reconnect history and per-user isolation', async () => {
    for (let i = 0; i < 34; i++) await Order.findByIdAndUpdate(order._id, { $set: { note: `edit ${i}` } });
    const first = await (await request('/api/orders/customer/notifications')).json();
    assert.equal(first.success, true); assert.equal(first.data.length, 30); assert.ok(first.nextCursor);
    const next = await (await request(`/api/orders/customer/notifications?before=${first.nextCursor}`)).json();
    assert.ok(next.data.length); assert.equal(first.data.some(a => next.data.some(b => b._id === a._id)), false);
    assert.equal(first.data[0].recipients, undefined);
    assert.equal((await (await request('/api/orders/customer/notifications', users[2])).json()).data.length, 0);
    assert.equal((await request('/api/orders/customer/notifications?before=invalid')).status, 400);
    assert.equal((await fetch(base + '/api/orders/customer/notifications')).status, 401);
    assert.equal((await request('/api/orders/customer/notifications', admin)).status, 403);
  });
  await t.test('successful removal adds a deletion notice, failed lookup does not', async () => {
    const before = await Notification.countDocuments();
    await Order.findByIdAndDelete(order._id); await Order.findByIdAndDelete(order._id);
    assert.equal(await Notification.countDocuments(), before + 1);
    assert.equal((await Notification.findOne().sort({ _id: -1 })).kind, 'deleted');
  });
  await t.test('admin create/edit/hide/delete broadcast invalidations without resetting lifetime', async () => {
    let response = await request('/api/announcements', admin, 'POST', { type: 'NEWS', title: 'Tin mới', content: 'Nội dung' });
    assert.equal(response.status, 201); const item = (await response.json()).data;
    response = await request(`/api/announcements/${item._id}`, admin, 'PUT', { content: 'Vừa thay đổi', isActive: false });
    assert.equal(response.status, 200); assert.equal((await response.json()).data.createdAt, item.createdAt);
    assert.equal((await (await fetch(base + '/api/announcements')).json()).data.some(row => row._id === item._id), false);
    assert.equal((await request(`/api/announcements/${item._id}`, admin, 'DELETE')).status, 200);
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.deepEqual(announcementEvents.slice(-3).map(event => event.action), ['created', 'updated', 'deleted']);
    assert.equal(announcementEvents.some(event => event.content), false);
  });
  await t.test('72-hour expiry filters immediately, deletes PROMO/NEWS and unshared safe media only', async () => {
    const now = new Date(), old = new Date(now - lifecycle.LIFETIME - 1000);
    const mediaName = `media-qa-expiry-${Date.now()}.jpg`, sharedName = `media-qa-shared-${Date.now()}.jpg`;
    for (const name of [mediaName, sharedName]) {
      const file = path.resolve(__dirname, '../uploads', name); files.push(file); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, 'test-only');
    }
    const expired = await Announcement.create({ type: 'PROMO', title: 'Expired', content: 'Expired', createdAt: old, imageUrl: `/uploads/${mediaName}` });
    await Announcement.create({ type: 'NEWS', title: 'Expired shared', content: 'Expired', createdAt: old, imageUrl: `/uploads/${sharedName}` });
    for (const type of ['BANNER', 'NOTIFICATION', 'TERMS_CUSTOMER', 'SUPPORT_CONTACT']) await Announcement.create({ type, title: type, content: type, createdAt: old, imageUrl: type === 'BANNER' ? `/uploads/${sharedName}` : '' });
    const fresh = await Announcement.create({ type: 'NEWS', title: 'Fresh', content: 'Fresh' });
    await Announcement.findByIdAndUpdate(expired._id, { title: 'Edit cannot extend expiry' });
    const publicItems = (await (await fetch(base + '/api/announcements')).json()).data;
    assert.equal(publicItems.some(item => item._id === String(expired._id)), false);
    assert.ok(publicItems.some(item => item._id === String(fresh._id)));
    assert.equal(await lifecycle.cleanupAnnouncements(io, now), 2);
    assert.equal(await Announcement.countDocuments(), 5);
    await assert.rejects(fs.access(files[0])); await fs.access(files[1]);
    assert.equal(await lifecycle.cleanupAnnouncements(io, now), 0);
    await lifecycle.deleteUnusedMedia('/uploads/../tests/customer-notifications.integration.test.cjs');
    await fs.access(__filename);
    assert.ok(await Notification.countDocuments(), 'order history must not expire with announcements');
  });
  await t.test('failed unlink stays queued and is retried even after the announcement is gone', async () => {
    const file = path.resolve(__dirname, '../uploads', `media-qa-retry-${Date.now()}.jpg`); files.push(file); await fs.writeFile(file, 'test-only');
    const url = '/uploads/' + path.basename(file);
    await Announcement.create({ type: 'NEWS', title: 'Cleanup retry', content: 'Retry', createdAt: new Date(Date.now() - lifecycle.LIFETIME - 1000), imageUrl: url });
    const original = fs.unlink;
    fs.unlink = async target => { if (target === file) throw new Error('simulated file lock'); return original(target); };
    try { assert.equal(await lifecycle.cleanupAnnouncements(io), 1); } finally { fs.unlink = original; }
    await fs.access(file);
    const Tasks = require('../models/AnnouncementMediaCleanup');
    assert.ok(await Tasks.exists({ _id: url }));
    assert.equal(await lifecycle.cleanupAnnouncements(io), 0);
    await assert.rejects(fs.access(file)); assert.equal(await Tasks.exists({ _id: url }), null);
  });
});
