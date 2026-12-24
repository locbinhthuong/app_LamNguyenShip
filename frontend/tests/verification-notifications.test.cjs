const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

test('API and auth hook deliver one verification update and clean up listeners', () => {
  const events = new EventEmitter();
  const storage = new Map([['customerToken', 'test-token'], ['customerRole', 'CUSTOMER']]);
  const sockets = [];
  const toasts = [];
  const updates = [];
  let cleanup;
  const globals = {
    console,
    window: {
      addEventListener: (name, listener) => events.on(name, listener),
      removeEventListener: (name, listener) => events.off(name, listener),
      dispatchEvent: event => events.emit(event.type, event)
    },
    localStorage: {
      getItem: key => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value)
    },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    Audio: class { play() { return Promise.resolve(); } }
  };
  function load(relativePath, imports) {
    const filename = path.join(__dirname, '..', relativePath);
    const { code } = transformSync(fs.readFileSync(filename, 'utf8'), {
      loader: 'jsx', format: 'cjs', define: { 'import.meta.env': '{}' }
    });
    const module = { exports: {} };
    vm.runInNewContext(code, {
      ...globals, module, exports: module.exports,
      require: name => {
        assert.ok(name in imports, `Unexpected import: ${name}`);
        return imports[name];
      }
    }, { filename });
    return module.exports;
  }
  const api = load('src/services/api.js', {
    axios: { create: () => ({ interceptors: { request: { use() {} }, response: { use() {} } } }) },
    'socket.io-client': { io: () => {
      const socket = new EventEmitter();
      // Socket.IO permits off(event) without a listener, unlike EventEmitter.
      socket.off = (event, listener) => listener
        ? socket.removeListener(event, listener) : socket.removeAllListeners(event);
      socket.disconnect = () => {};
      sockets.push(socket);
      return socket;
    } }
  });
  const { useAuthSocket } = load('src/hooks/useAuthSocket.jsx', {
    '../utils/customerAlerts': load('src/utils/customerAlerts.js', {
      '@capacitor/core': { Capacitor: { isNativePlatform: () => false } },
      '@capacitor-community/native-audio': { NativeAudio: {} }
    }),
    react: { useEffect: effect => { cleanup = effect(); } },
    '../context/ToastContext': { useToast: () => ({ showToast: (...args) => toasts.push(args) }) },
    '../services/api': api,
    '@capacitor/core': { Capacitor: { isNativePlatform: () => false } },
    '@capacitor-community/native-audio': { NativeAudio: {} }
  });
  events.on('user_verification_updated_event', event => updates.push(event.detail));
  useAuthSocket();
  sockets[0].emit('user_verification_updated', { verificationStatus: 'VERIFIED', rejectReason: null });
  assert.equal(updates.length, 1);
  assert.equal(toasts.length, 1);
  assert.equal(JSON.parse(storage.get('customerData')).verificationStatus, 'VERIFIED');

  events.emit('auth_change');
  assert.equal(sockets[0].listenerCount('user_verification_updated'), 0);
  assert.equal(sockets[1].listenerCount('user_verification_updated'), 1);
  sockets[1].emit('user_verification_updated', { verificationStatus: 'REJECTED', rejectReason: 'Test reason' });
  assert.equal(updates.length, 2);
  assert.equal(toasts.length, 2);
  assert.equal(JSON.parse(storage.get('customerData')).rejectReason, 'Test reason');
  cleanup();
  assert.equal(sockets[1].listenerCount('user_verification_updated'), 0);
  assert.equal(events.listenerCount('auth_change'), 0);
});
