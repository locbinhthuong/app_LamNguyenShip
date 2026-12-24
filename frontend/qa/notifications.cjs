const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tan Loc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const { setup } = require('./ui-fixtures.cjs');
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const out = path.join(__dirname, 'screenshots/customer-tet'); fs.mkdirSync(out, { recursive: true });
const results = [];
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-proxy-server'] });
  try {
    for (const shop of [false, true]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      await setup(context, { shop });
      const now = Date.now(), fresh = new Date(now).toISOString(), old = new Date(now - 73 * 3600000).toISOString();
      let announcements = [
        { _id: 'promo', type: 'PROMO', title: 'Đón xuân, giao hàng an tâm', content: 'Ưu đãi dành cho khách hàng AloShipp. Xem điều kiện của chương trình trước khi đặt đơn.', createdAt: fresh, imageUrl: 'https://customer-ui.test/assets/tet-launch-art.png' },
        { _id: 'old', type: 'NEWS', title: 'EXPIRED DO NOT SHOW', content: 'old', createdAt: old },
        { _id: 'notice', type: 'NOTIFICATION', title: 'Hỗ trợ xuyên Tết', content: 'Liên hệ tổng đài khi cần hỗ trợ đơn hàng.', createdAt: old }
      ];
      let feed = [{ _id: 'event1', orderId: 'qa-order', kind: 'updated', title: 'Đơn #QA123456', message: 'Tài xế đã nhận đơn', status: 'ACCEPTED', createdAt: fresh }];
      let failOrders = false;
      await context.route('**/api/announcements?*', route => route.fulfill({ json: { success: true, data: announcements } }));
      await context.route('**/api/orders/customer/notifications*', route => route.fulfill(failOrders ? { status: 503, json: { success: false } } : { json: { success: true, data: feed, nextCursor: null } }));
      const page = await context.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
      const prefix = shop ? '/shop' : '/customer';
      await page.goto('https://customer-ui.test' + (shop ? '/shop' : '/'));
      await page.waitForTimeout(1800);
      assert.equal(await page.locator('.home-notifications,.home-identity,.home-tet-banner,.home-editorial').count(), 0);
      assert.equal(await page.getByText('Đón xuân, giao hàng an tâm', { exact: true }).count(), 0);
      assert.equal(await page.locator('.home-location').count(), 1);
      assert.equal(await page.locator('.tet-app-backdrop').count(), 1);
      await page.screenshot({ path: path.join(out, shop ? 'shop-home.png' : 'customer-home.png') });
      await page.locator('.app-bottom-nav').getByRole('button', { name: 'Thông báo', exact: true }).click();
      await page.waitForURL('**' + prefix + '/notifications');
      await page.getByText('Đón xuân, giao hàng an tâm', { exact: true }).waitFor();
      assert.equal(await page.getByText('EXPIRED DO NOT SHOW').count(), 0);
      assert.equal(await page.getByText('Hỗ trợ xuyên Tết', { exact: true }).count(), 1);
      const a = await page.locator('[aria-labelledby="order-notification-heading"]').boundingBox();
      const b = await page.locator('[aria-labelledby="bulletin-heading"]').boundingBox(); assert(b.y >= a.y + a.height);
      await page.screenshot({ path: path.join(out, shop ? 'shop-notifications.png' : 'customer-notifications.png') });
      const next = { ...feed[0], _id: 'event2', message: 'Tài xế đã lấy hàng', status: 'PICKED_UP', createdAt: new Date(now + 1000).toISOString() }; feed = [next, ...feed];
      await page.evaluate(event => { for (let i = 0; i < 2; i++) window.dispatchEvent(new CustomEvent('customer_order_notification', { detail: event })); }, next);
      await page.getByText('Tài xế đã lấy hàng', { exact: true }).waitFor(); assert.equal(await page.locator('[data-notification-id="event2"]').count(), 1);
      announcements[0] = { ...announcements[0], title: 'Ưu đãi vừa cập nhật', content: 'Nội dung mới từ admin' };
      await page.evaluate(() => window.dispatchEvent(new Event('announcements_changed')));
      await page.getByText('Nội dung mới từ admin', { exact: true }).waitFor();
      assert.equal(await page.getByText('Đón xuân, giao hàng an tâm', { exact: true }).count(), 0);
      // Expiry while open, without a server event or manual page reload.
      announcements.push({ _id: 'soon', type: 'NEWS', title: 'Tin sắp hết hạn', content: 'Hết hạn sau vài giây', createdAt: new Date(Date.now() - 72 * 3600000 + 3000).toISOString() });
      await page.evaluate(() => window.dispatchEvent(new Event('announcements_changed')));
      await page.locator('[data-announcement-id="soon"]').waitFor();
      await page.locator('[data-announcement-id="soon"]').waitFor({ state: 'detached', timeout: 7000 });
      announcements = announcements.filter(item => item._id !== 'promo');
      await page.evaluate(() => window.dispatchEvent(new Event('announcements_changed')));
      await page.locator('[data-announcement-id="promo"]').waitFor({ state: 'detached' });
      failOrders = true; await page.evaluate(() => window.dispatchEvent(new Event('customer_socket_connected')));
      await page.getByText('Chưa tải được thông báo đơn hàng. Đang thử kết nối lại.').waitFor();
      assert.equal(await page.locator('[data-notification-id="event2"]').count(), 1);
      failOrders = false;
      feed.unshift({ ...next, _id: 'event3', message: 'Đơn hàng đã hoàn thành', status: 'COMPLETED', createdAt: new Date(now + 2000).toISOString() });
      await page.evaluate(() => window.dispatchEvent(new Event('customer_socket_connected')));
      await page.getByText('Đơn hàng đã hoàn thành', { exact: true }).waitFor();
      assert.equal(await page.locator('.notification-error').count(), 0);
      await page.locator('[data-notification-id="event3"]').click(); await page.waitForURL('**' + prefix + '/order/qa-order');
      assert.deepEqual(errors, []);
      results.push({ name: shop ? 'shop-notification-lifecycle' : 'customer-notification-lifecycle', passed: true });
      await context.close();
    }
    const context = await browser.newContext({ viewport: { width: 320, height: 740 } }); await setup(context);
    const page = await context.newPage(); await page.goto('https://customer-ui.test/'); await page.waitForTimeout(1800);
    const petal = page.locator('.tet-petals img').first();
    const transform = await petal.evaluate(el => getComputedStyle(el).transform); await page.waitForTimeout(150);
    assert.notEqual(await petal.evaluate(el => getComputedStyle(el).transform), transform);
    assert.equal(await page.locator('.tet-petals').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    await page.emulateMedia({ reducedMotion: 'reduce' }); assert.equal(await page.locator('.tet-petals').isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: path.join(out, 'home-320.png') }); await context.close();
    results.push({ name: 'small-screen-motion-and-accessibility', passed: true });
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(__dirname, 'notifications-results.json'), JSON.stringify(results, null, 2)); console.log(results);
})().catch(error => { console.error(error); process.exitCode = 1; });
