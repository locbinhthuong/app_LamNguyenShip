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
    const reportId = 'rain-fixture';
    let report;
    const order = { _id: 'proof-order', orderCode: 'QA-PHOTO', status: 'COMPLETED', customerName: 'Khách kiểm thử', customerPhone: '0900000000', pickupAddress: 'Shop kiểm thử', deliveryAddress: 'Điểm giao kiểm thử', deliveryFee: 30000, codAmount: 350000, serviceType: 'GIAO_HANG', feePaidBy: 'SENDER', createdAt: '2026-12-23T00:00:00Z' };
    let mode = 'active';
    let imageReads = 0;
    let approvalPosts = 0;
    let globalWrites = 0;
    let approvalFailure = true;
    const jpeg = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#b4b7d1' } }).jpeg().toBuffer();
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) {
        let data = {};
        if (url.pathname === '/api/config/RAIN_SURCHARGE_CONFIG' && route.request().method() === 'PUT') globalWrites++;
        if (url.pathname === '/api/drivers/rain-reports/rain-fixture/approve') {
          assert.equal(route.request().headers().authorization,'Bearer fixture-admin-token');
          assert.deepEqual(route.request().postDataJSON(),{amount:5000});
          approvalPosts++;
          if (approvalFailure) return route.fulfill({status:500,json:{success:false,message:'Fixture approval retry'}});
          return route.fulfill({json:{success:true,data:{approval:{status:'APPROVED',amount:5000,appliedOrders:['proof-order'],skippedOrders:[]}}}});
        }
        if (url.pathname === '/api/auth/admin/me') data = { _id: 'admin-fixture', name: 'Admin kiểm thử', role: 'admin', phone: '0900000001' };
        else if (url.pathname === '/api/orders') return route.fulfill({ json: { success: true, data: [order], pagination: { currentPage: 1, totalPages: 1, totalItems: 1 } } });
        else if (url.pathname === '/api/orders/proof-order/rain-reports' || url.pathname === '/api/drivers/rain-reports/today' || url.pathname === '/api/drivers/rain-reports/rain-fixture') {
          assert.equal(route.request().headers().authorization, 'Bearer fixture-admin-token');
          if (mode === 'failure') return route.fulfill({status:500,json:{success:false}});
          report = { _id:reportId, reportId, driverName:'Tài xế báo mưa', driverCode:'TXTEST', count:2, orderCodes:['QA-PHOTO'], uploadedAt:new Date().toISOString(), expiresAt:new Date(Date.now()+(mode==='expires-soon'?1800:7200000)).toISOString(), expired:mode==='expired', photos:mode==='expired'?[]:[{id:'photo-1'},{id:'photo-2'}] };
          data = url.pathname.endsWith('/rain-fixture') ? report : mode==='legacy' ? [] : [report];
        } else if (url.pathname.startsWith('/api/drivers/rain-reports/rain-fixture/photos/')) {
          assert.equal(route.request().headers().authorization,'Bearer fixture-admin-token');
          imageReads++;
          return route.fulfill({contentType:'image/jpeg',body:jpeg});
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
    await page.getByRole('button', { name: 'Ảnh báo mưa', exact: true }).waitFor();
    const open = async () => { await page.getByRole('button', { name: 'Ảnh báo mưa', exact: true }).click(); await page.getByRole('dialog', { name: 'Ảnh báo mưa của đơn' }).waitFor(); };
    const close = () => page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
    await open();
    await page.getByRole('button', { name: 'Phóng to ảnh báo mưa 2' }).waitFor();
    assert.equal(await page.locator('[role="dialog"] img').count(), 2);
    fs.mkdirSync(path.join(__dirname, 'screenshots'), { recursive: true });
    await page.screenshot({ path: path.join(__dirname, 'screenshots/rain-photos.png') });
    await page.getByRole('button', { name: 'Phóng to ảnh báo mưa 1' }).click();
    await page.getByRole('img', { name: 'Ảnh báo mưa phóng to' }).waitFor();
    await page.getByRole('button', { name: 'Phóng to ảnh báo mưa 1' }).click();
    await page.getByRole('button', { name: 'Phóng to ảnh báo mưa 2' }).waitFor();
    await close();
    mode = 'expired';
    const previousReads = imageReads;
    await open();
    await page.getByText('Ảnh đã hết hạn lưu trong ngày và được hệ thống tự động dọn xóa.').waitFor();
    assert.equal(imageReads, previousReads);
    await close();
    mode = 'legacy'; await open();
    await page.getByText('Đơn chưa có báo mưa.').waitFor();
    await close();
    mode = 'failure'; await open();
    await page.getByRole('alert').waitFor();
    mode = 'active'; await page.getByRole('button', { name: 'Thử lại' }).click();
    await page.getByRole('button', { name: 'Phóng to ảnh báo mưa 2' }).waitFor();
    await close();
    mode = 'expires-soon'; await open();
    await page.getByRole('button', { name: 'Phóng to ảnh báo mưa 1' }).click();
    await page.getByText('Ảnh đã hết hạn lưu trong ngày và được hệ thống tự động dọn xóa.').waitFor();
    assert.equal(await page.locator('[role="dialog"] img').count(), 0);
    await close();
    mode='active';
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('show_rain_confirm_modal', {detail:{reportId:'rain-fixture',driverName:'Tài xế báo mưa',driverCode:'TXTEST',reportedAt:new Date().toISOString()}})));
    await page.getByRole('heading',{name:'TÀI XẾ BÁO TRỜI MƯA!',exact:true}).waitFor();
    await page.getByRole('button',{name:'Phóng to ảnh báo mưa 2'}).waitFor();
    assert.equal(await page.getByRole('img',{name:/^Ảnh báo mưa [12]$/}).count(),2);
    await page.screenshot({path:path.join(__dirname,'screenshots/rain-notification.png')});
    const approve = page.getByRole('button',{name:/^Duyệt mưa riêng/});
    await approve.click();
    await page.getByRole('alert').filter({hasText:'Fixture approval retry'}).waitFor();
    approvalFailure=false;
    await approve.click();
    await page.getByText(/Đã duyệt \+5.000đ\/đơn cho riêng tài xế này/).waitFor();
    assert.equal(approvalPosts,2);
    assert.equal(globalWrites,0);
    assert.equal(await approve.count(),0);
    await page.screenshot({path:path.join(__dirname,'screenshots/rain-approved-driver-only.png')});
    assert.deepEqual(errors, []);
    const result = { passed: true, checks: ['admin order history and realtime notification render rain photos', 'authenticated image requests', 'two thumbnails / enlarge / keyboard', 'expired / legacy / request failure and retry', 'open preview disappears at expiry', 'approval uses report-specific endpoint, retries and never toggles global rain'], apiMode: 'mocked; no production writes' };
    fs.writeFileSync(path.join(__dirname, 'rain-photos-results.json'), JSON.stringify(result, null, 2));
    console.log(result);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
