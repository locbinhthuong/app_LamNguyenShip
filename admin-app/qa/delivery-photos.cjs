const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('../../backend/node_modules/sharp');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    await context.addInitScript(() => localStorage.setItem('admin_token', 'fixture-admin-token'));
    const order = { _id: 'proof-order', orderCode: 'QA-PHOTO', status: 'COMPLETED', customerName: 'Khách kiểm thử', customerPhone: '0900000000', pickupAddress: 'Shop kiểm thử', deliveryAddress: 'Điểm giao kiểm thử', deliveryFee: 30000, codAmount: 350000, serviceType: 'GIAO_HANG', feePaidBy: 'SENDER', createdAt: '2026-12-23T00:00:00Z' };
    let mode = 'active';
    let imageReads = 0;
    const jpeg = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#b4b7d1' } }).jpeg().toBuffer();
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) {
        let data = {};
        if (url.pathname === '/api/auth/admin/me') data = { _id: 'admin-fixture', name: 'Admin kiểm thử', role: 'admin', phone: '0900000001' };
        else if (url.pathname === '/api/orders') return route.fulfill({ json: { success: true, data: [order], pagination: { currentPage: 1, totalPages: 1, totalItems: 1 } } });
        else if (url.pathname === '/api/orders/proof-order/delivery-photos') {
          assert.equal(route.request().headers().authorization, 'Bearer fixture-admin-token');
          if (mode === 'failure') return route.fulfill({ status: 500, json: { success: false } });
          data = { count: mode === 'legacy' ? 0 : 2, uploadedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + (mode === 'expires-soon' ? 1600 : 7200000)).toISOString(), expired: mode === 'expired', photos: ['expired', 'legacy'].includes(mode) ? [] : [{ id: 'photo-1' }, { id: 'photo-2' }] };
        } else if (url.pathname.startsWith('/api/orders/proof-order/delivery-photos/')) {
          assert.equal(route.request().headers().authorization, 'Bearer fixture-admin-token');
          imageReads++;
          return route.fulfill({ contentType: 'image/jpeg', body: jpeg });
        }
        return route.fulfill({ json: { success: true, data } });
      }
      if (url.hostname === 'admin-ui.test') {
        const requested = path.join(__dirname, '../dist', url.pathname);
        const file = fs.existsSync(requested) && fs.statSync(requested).isFile() ? requested : path.join(__dirname, '../dist/index.html');
        const types = { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.html': 'text/html' };
        return route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
      }
      return route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.goto('https://admin-ui.test/orders');
    await page.getByRole('button', { name: 'Ảnh giao hàng', exact: true }).waitFor();
    const open = async () => { await page.getByRole('button', { name: 'Ảnh giao hàng', exact: true }).click(); await page.getByRole('dialog', { name: 'Ảnh xác nhận giao hàng' }).waitFor(); };
    const close = () => page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
    await open();
    await page.getByRole('button', { name: 'Phóng to ảnh 2' }).waitFor();
    assert.equal(await page.locator('[role="dialog"] img').count(), 2);
    fs.mkdirSync(path.join(__dirname, 'screenshots'), { recursive: true });
    await page.screenshot({ path: path.join(__dirname, 'screenshots/delivery-photos.png') });
    await page.getByRole('button', { name: 'Phóng to ảnh 1' }).click();
    await page.getByRole('img', { name: 'Ảnh giao hàng phóng to' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Phóng to ảnh 2' }).waitFor();
    await close();
    mode = 'expired';
    const previousReads = imageReads;
    await open();
    await page.getByText('Ảnh đã hết hạn lưu 3 ngày và được hệ thống tự động dọn xóa.').waitFor();
    assert.equal(imageReads, previousReads);
    await close();
    mode = 'legacy'; await open();
    await page.getByText('Đơn chưa có ảnh xác nhận giao hàng.').waitFor();
    await close();
    mode = 'failure'; await open();
    await page.getByRole('alert').waitFor();
    mode = 'active'; await page.getByRole('button', { name: 'Thử lại' }).click();
    await page.getByRole('button', { name: 'Phóng to ảnh 2' }).waitFor();
    await close();
    mode = 'expires-soon'; await open();
    await page.getByRole('button', { name: 'Phóng to ảnh 1' }).click();
    await page.getByText('Ảnh đã hết hạn lưu 3 ngày và được hệ thống tự động dọn xóa.').waitFor();
    assert.equal(await page.locator('[role="dialog"] img').count(), 0);
    assert.deepEqual(errors, []);
    const result = { passed: true, checks: ['admin history opens photos', 'authenticated image requests', 'two thumbnails / enlarge / keyboard', 'expired / legacy / request failure and retry', 'open preview disappears at expiry'], apiMode: 'mocked; no production writes' };
    fs.writeFileSync(path.join(__dirname, 'delivery-photos-results.json'), JSON.stringify(result, null, 2));
    console.log(result);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
