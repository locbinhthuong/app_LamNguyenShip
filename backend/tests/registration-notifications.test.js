const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const jwt = require('jsonwebtoken');

// Isolate storage and push delivery: never connect to the production DB or FCM.
const users = [];
class TestUser {
  constructor(data) { Object.assign(this, data, { _id: String(users.length + 1) }); }
  async save() { if (!users.includes(this)) users.push(this); }
  static async findOne({ phone }) { return users.find(user => user.phone === phone); }
  static async findById(id) { return users.find(user => user._id === id); }
}
require.cache[require.resolve('../models/User')] = { loaded: true, exports: TestUser };
require.cache[require.resolve('../models/Admin')] = {
  loaded: true,
  exports: { findById: async id => id === 'test-admin'
    ? { _id: id, role: 'admin', status: 'active', tokenVersion: 0 } : null }
};
require.cache[require.resolve('../utils/notification')] = {
  loaded: true,
  exports: {
    sendNotification: async () => { throw new Error('Unexpected FCM call'); },
    sendMultipleNotifications: async () => { throw new Error('Unexpected FCM call'); }
  }
};
const { setupSocket } = require('../sockets');
const authRoutes = require('../routes/authRoutes');
const userRoutes = require('../routes/userRoutes');

function nextEvent(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for ${event}`));
    }, 1500);
    function handler(payload) { clearTimeout(timer); resolve(payload); }
    socket.once(event, handler);
  });
}

test('registration and verification requests reach the connected admin', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'local-registration-notification-test';
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);
  setupSocket(io);
  app.use(express.json());
  app.use((req, res, next) => { req.io = io; next(); });
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const adminToken = jwt.sign({ id: 'test-admin', role: 'admin', tokenVersion: 0 }, process.env.JWT_SECRET);
  const clients = [];
  const admin = connect(base, {
    auth: { token: adminToken },
    transports: ['websocket'], reconnection: false
  });
  t.after(async () => {
    admin.disconnect();
    clients.forEach(client => client.disconnect());
    await new Promise(resolve => io.close(resolve));
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  await nextEvent(admin, 'connect');
  const tokens = [];
  const post = (path, body, token, method = 'POST') => fetch(`${base}${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body)
  });

  for (const [index, role] of ['CUSTOMER', 'SHOP'].entries()) {
    await t.test(`new ${role} sends pending notification`, async () => {
      const pending = nextEvent(admin, 'new_verification_request');
      const responsePromise = post('/api/auth/customer/register', {
        name: `Test ${role}`, phone: `090000000${index}`, password: 'test-only-password', role,
        shopName: role === 'SHOP' ? 'Test shop' : undefined
      });
      const [payload, response] = await Promise.all([pending, responsePromise]);
      assert.equal(response.status, 201);
      const body = await response.json();
      tokens.push(body.data.token);
      assert.equal(body.data.user.verificationStatus, 'PENDING');
      assert.equal(payload.userId, body.data.user.id);
      assert.equal(payload.role, role);
      assert.ok(payload.verificationRequestedAt);
    });
  }

  await t.test('resubmitted verification reaches admin', async () => {
    const pending = nextEvent(admin, 'new_verification_request');
    const [payload, response] = await Promise.all([
      pending, post('/api/users/request-verification', { zaloPhone: '0900000000', verificationNote: 'Please verify' }, tokens[0])
    ]);
    assert.equal(response.status, 200);
    assert.equal(payload.userId, '1');
    assert.equal(payload.verificationNote, 'Please verify');
  });

  await t.test('duplicate registration does not notify admin', async () => {
    const received = [];
    const listener = payload => received.push(payload);
    admin.on('new_verification_request', listener);
    const response = await post('/api/auth/customer/register', {
      name: 'Duplicate', phone: '0900000000', password: 'test-only-password', role: 'CUSTOMER'
    });
    assert.equal(response.status, 400);
    // A socket round trip acts as a delivery barrier for earlier events.
    const pong = nextEvent(admin, 'pong');
    admin.emit('ping', {});
    await pong;
    admin.off('new_verification_request', listener);
    assert.equal(received.length, 0);
    assert.equal(users.length, 2);
  });

  for (const token of tokens) {
    const client = connect(base, { auth: { token }, transports: ['websocket'], reconnection: false });
    clients.push(client);
    await nextEvent(client, 'connect');
  }

  for (const [index, status] of ['VERIFIED', 'REJECTED'].entries()) {
    await t.test(`${status} reaches only its customer exactly once`, async () => {
      const received = [[], []];
      const listeners = clients.map((client, i) => {
        const listener = payload => received[i].push(payload);
        client.on('user_verification_updated', listener);
        return listener;
      });
      try {
        const pending = nextEvent(clients[index], 'user_verification_updated');
        const [payload, response] = await Promise.all([
          pending, post(`/api/users/${index + 1}/verify`, { status, rejectReason: 'Test reason' }, adminToken, 'PUT')
        ]);
        assert.equal(response.status, 200);
        assert.equal(payload.verificationStatus, status);
        assert.equal(users[index].verificationStatus, status);
        await Promise.all(clients.map(async client => {
          const pong = nextEvent(client, 'pong');
          client.emit('ping', {});
          await pong;
        }));
        assert.equal(received[index].length, 1);
        assert.equal(received[1 - index].length, 0);
      } finally {
        clients.forEach((client, i) => client.off('user_verification_updated', listeners[i]));
      }
    });
  }

  await t.test('verification routes reject unauthenticated requests and customer approval', async () => {
    assert.equal((await post('/api/users/request-verification', {})).status, 401);
    assert.equal((await post('/api/users/1/verify', { status: 'VERIFIED' }, tokens[0], 'PUT')).status, 403);
  });
});
