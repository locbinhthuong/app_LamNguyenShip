// Runs the production bundle with native bridge stubs and isolated API fixtures.
// This checks WebView JavaScript behavior, not an installed iPhone/Android binary.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tan Loc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const { setup } = require('./ui-fixtures.cjs');
const assert = require('node:assert/strict');

async function nativeBridge(context, platform, storage) {
  await context.addInitScript(({ platform, storage }) => {
    // Seed only the first launch so expiry cleanup survives a full page redirect.
    if (!sessionStorage.getItem('startup-qa-seeded')) {
      localStorage.clear();
      for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
      sessionStorage.setItem('startup-qa-seeded', '1');
    }
    if (platform === 'web') return;
    window.CapacitorCustomPlatform = { name: platform };
    window.nativeCalls = [];
    const methods = {
      SplashScreen: ['hide'], StatusBar: ['setStyle', 'setBackgroundColor'],
      Keyboard: ['setAccessoryBarVisible'], App: ['getInfo'], Haptics: ['impact'],
      FirebaseMessaging: ['addListener', 'removeListener', 'checkPermissions', 'getToken'],
      PushNotifications: ['checkPermissions', 'register'],
    };
    window.Capacitor = {
      PluginHeaders: Object.entries(methods).map(([name, names]) => ({ name, methods: names.map(name => ({ name, rtype: 'promise' })) })),
      nativePromise: async (plugin, method) => {
        window.nativeCalls.push(`${plugin}.${method}`);
        if (method === 'checkPermissions') return { receive: 'denied' };
        if (method === 'getInfo') return { version: '1.11.5', build: '97' };
        return {};
      },
    };
  }, { platform, storage });
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-proxy-server'] });
  let passed = 0;
  try {
    for (const platform of ['ios', 'android', 'web']) {
      for (const stale of [false, true]) {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const { requests } = await setup(context, { guest: true });
        await nativeBridge(context, platform, stale ? { customerRole: 'SHOP', activeMode: 'SHOP' } : {});
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto('https://customer-ui.test/login');
        await page.locator('#splash-screen').waitFor({ state: 'detached' });
        await page.getByRole('link', { name: 'Trang chủ', exact: true }).tap();
        await page.locator('.home-service').first().waitFor();
        assert.equal(new URL(page.url()).pathname, '/');
        assert.equal(await page.locator('#splash-screen').count(), 0);
        assert(!requests.some(r => ['/auth/customer/me', '/orders/customer/my'].includes(r.path)), 'Guest must not request private data');
        if (platform !== 'web') assert.equal(await page.evaluate(() => nativeCalls.filter(x => x === 'SplashScreen.hide').length), 1);
        assert.deepEqual(errors, []);
        console.log(`PASS ${platform}: Login -> Home, ${stale ? 'stale SHOP storage' : 'clean guest'}`);
        passed++;
        await context.close();
      }
    }
    // Keep authenticated shop/customer entry behavior and verify expired sessions.
    for (const scenario of [
      { role: 'SHOP', mode: 'SHOP', path: '/shop' },
      { role: 'SHOP', mode: 'CUSTOMER', path: '/' },
      { role: 'CUSTOMER', mode: 'SHOP', path: '/' },
      { role: 'SHOP', mode: 'SHOP', expired: true, path: '/login' },
    ]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await setup(context, { guest: true, shop: scenario.role === 'SHOP' });
      await nativeBridge(context, 'ios', { customerToken: 'qa-session', customerRole: scenario.role, activeMode: scenario.mode });
      if (scenario.expired) await context.route('**/api/orders/customer/my', route => route.fulfill({ status: 401, json: { message: 'Expired test session' } }));
      const page = await context.newPage();
      await page.goto('https://customer-ui.test/');
      await page.waitForURL(url => url.pathname === scenario.path);
      await page.locator('#splash-screen').waitFor({ state: 'detached' });
      if (scenario.expired) {
        assert.deepEqual(await page.evaluate(() => ['customerToken', 'customerRole', 'activeMode'].map(k => localStorage.getItem(k))), [null, null, null]);
        await page.getByRole('link', { name: 'Trang chủ', exact: true }).tap();
        await page.locator('.home-service').first().waitFor();
        assert.equal(new URL(page.url()).pathname, '/');
      } else await page.locator('.home-service').first().waitFor();
      console.log(`PASS ios: ${scenario.role}/${scenario.mode}${scenario.expired ? ' expired -> guest home' : ''}`);
      passed++;
      await context.close();
    }
    for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 400 }]) {
      const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
      await setup(context, { guest: true });
      await nativeBridge(context, 'ios', { activeMode: 'SHOP' });
      const page = await context.newPage();
      await page.goto('https://customer-ui.test/login');
      await page.locator('#splash-screen').waitFor({ state: 'detached' });
      await page.locator('.tet-auth-page').evaluate(el => {
        if (getComputedStyle(el).overflowY !== 'auto') throw Error('Login must allow touch scrolling');
        el.scrollTop = el.scrollHeight;
      });
      const home = page.getByRole('link', { name: 'Trang chủ', exact: true });
      const box = await home.boundingBox();
      assert(box.y >= 0 && box.y + box.height <= viewport.height, 'Home must be reachable without scrolling the hidden app root');
      assert(await home.evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }));
      await home.tap();
      await page.locator('.home-service').first().waitFor();
      console.log(`PASS ios: reachable Home at ${viewport.width}x${viewport.height}`);
      passed++;
      await context.close();
    }
    console.log(`${passed} mobile startup/navigation scenarios passed.`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
