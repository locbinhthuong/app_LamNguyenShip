/* Local fixture browser only: no live API or driver accounts. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = 'https://driver-startup.test';
const root = path.resolve(__dirname, '../dist');
const output = path.join(__dirname, 'screenshots');
const driver = { _id: 'startup-fixture', name: 'Tài xế kiểm thử', driverCode: 'TXTEST', isOnline: false, status: 'active', driverType: 'FULLTIME', stats: {} };

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--no-proxy-server'] });
  try {
    async function open({ width = 390, height = 844, anonymous = false, reduced = false, brokenBundle = false, profileFailure = false } = {}) {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: reduced ? 'reduce' : 'no-preference', serviceWorkers: 'block' });
      await context.addInitScript(({ driver, anonymous }) => {
        localStorage.setItem('location_disclosure_accepted', 'true');
        if (!anonymous) {
          localStorage.setItem('driver_token', 'qa-only');
          localStorage.setItem('driver_info', JSON.stringify(driver));
        }
      }, { driver, anonymous });
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.pathname.startsWith('/api/')) {
          let data = [];
          if (url.pathname === '/api/auth/driver/me') {
            await new Promise(resolve => setTimeout(resolve, 2000));
            if (profileFailure) return route.fulfill({ status: 503, json: { success: false } });
            data = driver;
          } else if (url.pathname.startsWith('/api/config/')) data = { value: {} };
          else if (url.pathname.startsWith('/api/revenue/')) data = {};
          return route.fulfill({ json: { success: true, data } });
        }
        if (url.origin !== base) return route.abort();
        if (brokenBundle && url.pathname.endsWith('.js')) return route.abort();
        let file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (!file.startsWith(root + path.sep) && file !== root) return route.abort();
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
        const contentType = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' }[path.extname(file)] || 'application/octet-stream';
        return route.fulfill({ contentType, body: fs.readFileSync(file) });
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base, { waitUntil: 'load' });
      return { context, page, errors };
    }

    for (const [width, height] of [[320, 720], [390, 844], [440, 956], [844, 390]]) {
      const { context, page, errors } = await open({ width, height });
      const splash = page.locator('#splash-screen');
      assert.equal(await splash.isVisible(), true, 'Splash remains while restoring the driver session');
      await page.locator('.splash-logo').evaluate(image => image.decode());
      await page.locator('.splash-art').evaluate(image => image.decode());
      assert.equal(await page.locator('.splash-flowers i').count(), 14);
      const bounds = await page.locator('.splash-brand').boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width && bounds.y >= 0 && bounds.y + bounds.height <= height);
      const before = await page.locator('.splash-flowers i').first().evaluate(el => getComputedStyle(el).transform);
      await page.waitForTimeout(150);
      const after = await page.locator('.splash-flowers i').first().evaluate(el => getComputedStyle(el).transform);
      assert.notEqual(before, after, 'Mai flowers move without interaction');
      await page.screenshot({ path: path.join(output, `startup-tet-${width}.png`) });
      await splash.waitFor({ state: 'detached', timeout: 7000 });
      await page.locator('.driver-nav').waitFor();
      assert.deepEqual(errors, []);
      await page.getByRole('link', { name: 'Đơn của tôi', exact: true }).click();
      assert.equal(await splash.count(), 0, 'Navigation must not restart the splash');
      await context.close();
      console.log('PASS startup, falling flowers, ready handoff and navigation', width, height);
    }
    {
      const { context, page } = await open({ reduced: true });
      assert.equal(await page.locator('.splash-flowers').evaluate(el => getComputedStyle(el).display), 'none');
      assert.equal(await page.locator('.splash-dots i').first().evaluate(el => getComputedStyle(el).animationName), 'none');
      await context.close();
      console.log('PASS reduced motion');
    }
    for (const options of [{ anonymous: true }, { profileFailure: true }]) {
      const { context, page, errors } = await open(options);
      await page.locator('#splash-screen').waitFor({ state: 'detached', timeout: 7000 });
      if (options.anonymous) assert.ok(page.url().endsWith('/login'));
      else await page.locator('.driver-nav').waitFor();
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS', options.anonymous ? 'anonymous login startup' : 'cached driver with profile API unavailable');
    }
    {
      const { context, page } = await open({ brokenBundle: true });
      await page.getByRole('button', { name: 'Thử lại', exact: true }).waitFor({ timeout: 15000 });
      await page.screenshot({ path: path.join(output, 'startup-recovery.png') });
      await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Thử lại', exact: true }).click()]);
      assert.equal(await page.locator('#splash-recovery').isVisible(), false);
      await context.close();
      console.log('PASS bundle failure offers working reload');
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
