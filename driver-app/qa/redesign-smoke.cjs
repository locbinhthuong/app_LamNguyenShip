/* Local browser verification; all API requests are intercepted with fixtures. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.QA_BASE_URL || 'https://driver-ui.test';
const output = path.join(__dirname, 'screenshots');
fs.mkdirSync(output, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--no-proxy-server', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', permissions: ['geolocation', 'camera'], geolocation: { latitude: 10.03, longitude: 105.77 } });
  const driver = { _id: 'driver-qa', name: 'Tài xế kiểm thử', driverCode: 'TX194196', phone: '0900000099', vehicleType: 'motorcycle', licensePlate: '65A1-12345', isOnline: false, status: 'active', commissionRate: 15, stats: {}, driverType: 'FULLTIME' };
  const common = { serviceType: 'GIAO_HANG', customerName: 'Khách kiểm thử', customerPhone: '0900000000', receiverName: 'Chị Sui Hằng', receiverPhone: '0900000001', senderName: 'Chộn Lộn Xộn · Cn Trần Nam Phú', senderPhone: '0900000002', pickupAddress: '390F Trần Nam Phú, Tân An, TP Cần Thơ', deliveryAddress: '89 Nguyễn Hiền, khu dân cư 91B', deliveryFee: 45000, codAmount: 245000, adminBonus: 7000, kpiBonus: 1000, createdBy: 'dispatcher', createdAt: '2026-12-23T01:00:00Z', updatedAt: '2026-12-23T01:00:00Z', items: ['Trà sữa x 2'], note: 'Gọi điện trước khi đến sảnh tòa nhà.', feePaidBy: 'RECEIVER' };
  const orders = [
    { ...common, _id: 'active-1', orderCode: 'AS-84920', status: 'ACCEPTED', assignedTo: driver._id, acceptedAt: new Date().toISOString() },
    { ...common, _id: 'complete-1', orderCode: 'AS-84915', status: 'COMPLETED', assignedTo: driver._id, deliveredAt: new Date().toISOString() },
    { ...common, _id: 'cancelled-1', orderCode: 'AS-84910', status: 'CANCELLED', assignedTo: driver._id },
  ];
  const pending = { ...common, _id: 'pending-1', orderCode: 'AS-84921', status: 'PENDING', assignedTo: null, adminBonus: 0, kpiBonus: 0 };
  let completionFailure = false;
  let completedUploads = 0;
  let walletFailure = false;
  let availableOverride = null;
  let tileFailure = false;
  let myOrdersFailure = false;
  let withdrawalCount = 0;
  let profileSaveCount = 0;
  let debtMode = false;
  let paymentCount = 0;
  let manualPaymentCount = 0;
  const errors = [];
  await context.addInitScript(({ driver }) => {
    if (sessionStorage.getItem('qa_anonymous')) return;
    localStorage.setItem('driver_token', 'local-qa-fixture');
    localStorage.setItem('driver_info', JSON.stringify(driver));
    localStorage.setItem('location_disclosure_accepted', 'true');
  }, { driver });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname;
    if (endpoint.startsWith('/api/')) {
      let data = {};
      if (endpoint === '/api/auth/driver/me') {
        if (route.request().method() === 'PUT') { profileSaveCount++; Object.assign(driver, route.request().postDataJSON()); }
        data = driver;
      }
      else if (endpoint === '/api/auth/driver/status') { driver.isOnline = route.request().postDataJSON().isOnline; data = driver; }
      else if (endpoint === '/api/orders/available') data = driver.isOnline ? (availableOverride === null ? (pending.status === 'PENDING' ? [pending] : []) : availableOverride.filter(order => order.status === 'PENDING')) : [];
      else if (endpoint === '/api/orders/my') {
        if (myOrdersFailure) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Lỗi tải đơn kiểm thử' }) });
        data = orders;
      } else if (/^\/api\/orders\/[^/]+(?:\/(accept|pickup|complete))?$/.test(endpoint)) {
        const [, , , id, action] = endpoint.split('/');
        data = id === pending._id ? pending : (orders.find(order => order._id === id) || availableOverride?.find(order => order._id === id));
        if (action === 'accept') { data.status = 'ACCEPTED'; data.assignedTo = driver._id; data.acceptedAt = new Date().toISOString(); orders.push(data); }
        if (action === 'pickup') { data.status = 'PICKED_UP'; data.pickedUpAt = new Date().toISOString(); }
        if (action === 'complete') {
          const body = route.request().postDataBuffer();
          const count = (body.toString('latin1').match(/name="photos"/g) || []).length;
          assert.ok(count >= 1 && count <= 2, 'Completion sends 1–2 image files');
          assert.ok(body.length < 1024 * 1024, 'Upload stays below 1 MB proxy limit');
          if (completionFailure) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Không lưu được ảnh, vui lòng thử lại.' }) });
          completedUploads++;
          data.status = 'COMPLETED'; data.deliveredAt = new Date().toISOString();
          data.deliveryProof = { count, uploadedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 72 * 3600000).toISOString() };
        }
      } else if (endpoint === '/api/revenue/driver/me') data = { dailyOrders: 18, weeklyOrders: 95, monthlyOrders: 240, yearlyOrders: 1800, dailyFee: 650000, weeklyFee: 1200000, monthlyFee: 3000000, totalFee: 6000000, chartData: Array.from({ length: 7 }, (_, index) => ({ label: index === 6 ? 'CN' : `T${index + 2}`, orders: index + 1, fee: (index + 1) * 10000 })) };
      else if (endpoint === '/api/wallets/driver/me') {
        if (walletFailure) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false }) });
        data = { availableBalance: 435000, pendingAmount: 50000, transactions: [
          { _id: 'tx-1', type: 'DEPOSIT', status: 'SUCCESS', amount: 50000, description: 'Thưởng nóng đơn #AS-84915', createdAt: new Date().toISOString() },
          { _id: 'tx-2', type: 'WITHDRAW_REQUEST', status: 'PENDING', amount: -50000, createdAt: new Date().toISOString() },
          { _id: 'tx-3', type: 'WITHDRAW_SUCCESS', status: 'SUCCESS', amount: -300000, bankInfo: { bankName: 'Techcombank' }, createdAt: new Date().toISOString() },
        ] };
      } else if (endpoint === '/api/wallets/driver/request-withdraw') { withdrawalCount++; data = {}; }
      else if (endpoint === '/api/debts/driver/me') data = { transactions: [], unpaidDays: debtMode ? [{ date: '2026-12-22', amount: 75000 }] : [], pendingDays: [] };
      else if (endpoint === '/api/payos/driver/create-link') {
        paymentCount++;
        assert.deepEqual(route.request().postDataJSON(), { amount: 75000, targetDate: '2026-12-22' });
        return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, fallbackAllowed: true, message: 'PayOS mock fallback' }) });
      } else if (endpoint === '/api/debts/driver/request-payment') {
        manualPaymentCount++;
        assert.deepEqual(route.request().postDataJSON(), { amount: 75000, targetDate: '2026-12-22' });
      } else if (endpoint === '/api/announcements') data = [];
      else if (endpoint.startsWith('/api/config/')) data = { value: {} };
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
    }
    if (/^mt[0-3]\.google\.com$/.test(url.hostname) && endpoint.startsWith('/vt/')) {
      if (tileFailure) return route.abort();
      return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#eff4ff"/><path d="M0 128H256M128 0V256" stroke="#c4c5d7"/><text x="20" y="30" fill="#434655">QA tile (mock)</text></svg>' });
    }
    if (url.origin === new URL(base).origin) {
      if (process.env.QA_BASE_URL) return route.continue();
      const root = path.resolve(__dirname, '../dist');
      let file = path.resolve(root, '.' + decodeURIComponent(endpoint));
      if (!file.startsWith(root + path.sep) && file !== root) return route.abort();
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
      const type = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' }[path.extname(file)] || 'application/octet-stream';
      return route.fulfill({ contentType: type, body: fs.readFileSync(file) });
    }
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', err => { errors.push(err.message); console.error('BROWSER ERROR:', err.message); });
  page.on('dialog', dialog => dialog.accept());
  const go = async route => {
    await page.goto(base + route);
    try { await page.locator(route.startsWith('/profile') ? '#animated-page-scroll-container h1' : '.driver-nav').first().waitFor({ timeout: 12000 }); }
    catch (error) { console.log('PAGE:', await page.locator('body').innerText()); await page.screenshot({ path: path.join(output, 'failure.png') }); throw error; }
    await page.waitForTimeout(400);
    await page.locator('#splash-screen').waitFor({ state: 'hidden' });
  };
  const screenshot = async name => page.screenshot({ path: path.join(output, `${name}.png`), fullPage: false });

  if (process.env.QA_PHOTO_ONLY === '1') {
    await page.setViewportSize({ width: 320, height: 640 });
    await go('/order/active-1');
    await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).click();
    await page.getByRole('button', { name: 'Hoàn thành chuyến', exact: true }).click();
    await page.evaluate(() => {
      window.originalCamera = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Denied fixture', 'NotAllowedError'));
    });
    await page.getByRole('button', { name: 'Chụp ảnh (0/2)' }).click();
    await page.getByRole('alert').filter({ hasText: 'Chưa được cấp quyền camera' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Gửi ảnh & hoàn thành đơn' }).isDisabled(), true);
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = window.originalCamera; });
    await page.getByRole('button', { name: 'Chụp ảnh (0/2)' }).click();
    await page.waitForFunction(() => document.querySelector('.driver-proof-camera video')?.videoWidth > 0);
    await page.evaluate(() => { window.testCameraStream = document.querySelector('.driver-proof-camera video').srcObject; });
    await page.getByRole('button', { name: 'Đóng chụp ảnh' }).click();
    assert.equal(await page.evaluate(() => window.testCameraStream.getTracks().every(track => track.readyState === 'ended')), true);
    assert.equal(orders[0].status, 'PICKED_UP');
    await page.getByRole('button', { name: 'Hoàn thành chuyến', exact: true }).click();
    await captureProof();
    await captureProof();
    const box = await page.getByRole('dialog').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 320 && box.y >= 0 && box.y + box.height <= 640);
    assert.ok(await page.getByRole('dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    const submitBox = await page.getByRole('button', { name: 'Gửi ảnh & hoàn thành đơn' }).boundingBox();
    assert.ok(submitBox.y + submitBox.height <= 640);
    await screenshot('22-proof-camera-320');
    await page.getByRole('button', { name: 'Đóng chụp ảnh' }).click();
    assert.equal(orders[0].status, 'PICKED_UP', 'Closing modal cannot complete an order');
    assert.deepEqual(errors, []);
    const result = { passed: true, checks: ['camera denied and retry', 'stream stopped on close', 'two photos at 320x640', 'visible submit and no horizontal overflow', 'cancel preserves order status'] };
    fs.writeFileSync(path.join(__dirname, 'delivery-camera-results.json'), JSON.stringify(result, null, 2));
    console.log(result);
    await browser.close();
    return;
  }

  await go('/');
  await page.getByRole('button', { name: 'Bật nhận đơn', exact: true }).waitFor();
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  assert.equal(await nav.getByRole('link').count(), 4, 'Restore all four original navigation destinations');
  await nav.getByRole('link', { name: 'Thông tin cá nhân', exact: true }).click();
  await page.getByRole('heading', { name: 'Thông tin cá nhân', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Bảng Mốc Cấp Bậc & Chiết Khấu' }).waitFor();
  await page.waitForTimeout(400);
  await screenshot('06-profile-restored');
  await page.getByRole('button', { name: 'Chỉnh sửa hồ sơ', exact: true }).click();
  await page.getByRole('heading', { name: 'Cập nhật hồ sơ', exact: true }).waitFor();
  for (const name of ['name', 'vehicleType', 'licensePlate', 'cccd', 'gplx', 'password']) assert.equal(await page.locator(`[name="${name}"]`).count(), 1);
  await screenshot('08-profile-edit');
  await page.locator('[name="name"]').fill('Tài xế đã cập nhật');
  await page.getByRole('button', { name: 'Lưu hồ sơ', exact: true }).click();
  await page.getByRole('heading', { name: 'Thông tin cá nhân', exact: true }).waitFor();
  assert.equal(profileSaveCount, 1);
  assert.equal(driver.name, 'Tài xế đã cập nhật');
  await page.getByRole('button', { name: 'Chỉnh sửa hồ sơ', exact: true }).click();
  await page.getByRole('button', { name: 'Trở lại', exact: true }).first().click();
  for (const label of ['Điều khoản sử dụng', 'Chính sách bảo mật', 'Hỗ trợ / Liên hệ']) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.getByText('Chưa có điều khoản nào được đăng.').waitFor();
    await page.getByRole('button', { name: '✕', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.getByRole('heading', { name: 'Xác nhận đăng xuất' }).waitFor();
  await page.getByRole('button', { name: 'Hủy', exact: true }).click();
  await page.getByRole('button', { name: 'Yêu cầu Xoá tài khoản', exact: true }).click();
  await page.getByRole('heading', { name: 'Xoá tài khoản?' }).waitFor();
  await page.getByRole('button', { name: 'Hủy bỏ', exact: true }).click();
  await page.getByRole('heading', { name: 'Thông tin cá nhân', exact: true }).waitFor();
  await go('/');
  await page.getByRole('button', { name: 'Lịch ca', exact: true }).click();
  await page.getByRole('heading', { name: /Lịch Làm Việc Tuần/ }).waitFor();
  await screenshot('09-weekly-schedule');
  await page.getByRole('button', { name: /Đăng ký Tuần tới/ }).click();
  await page.getByRole('button', { name: '✕', exact: true }).click();
  await screenshot('01-home-offline');
  await page.getByRole('button', { name: 'Bật nhận đơn', exact: true }).click();
  await page.getByRole('tab', { name: /Chờ nhận/ }).click();
  await page.getByText('AS-84921', { exact: true }).waitFor();
  await page.waitForTimeout(3100);
  await screenshot('01-home-online');
  assert.equal(await page.locator('.driver-season, .driver-tet-banner, .lucide-settings').count(), 0);
  const top = await page.locator('.driver-topline').boundingBox();
  assert.ok(top.height <= 45, 'Compact header stays on one row');
  assert.ok((await page.locator('.driver-home-orders').boundingBox()).height > 500, 'Orders receive the reclaimed space');
  assert.ok(await page.locator('.driver-app-shell').evaluate(el => getComputedStyle(el, '::before').backgroundImage.includes('tet-driver-banner.png')));
  const toolsBox = await page.locator('.driver-home-tools').boundingBox();
  const incomeBox = await page.locator('.driver-income').boundingBox();
  assert.ok(Math.abs(toolsBox.y - incomeBox.y) < 2 && Math.abs(toolsBox.height - incomeBox.height) < 2);
  const scheduleBox = await page.getByRole('button', { name: 'Lịch ca', exact: true }).boundingBox();
  const rainBox = await page.getByRole('button', { name: 'Báo mưa', exact: true }).boundingBox();
  assert.ok(rainBox.y > scheduleBox.y && Math.abs(rainBox.x - scheduleBox.x) < 1);
  await page.getByRole('button', { name: 'Báo mưa', exact: true }).click();
  await page.getByRole('heading', { name: 'Chụp ảnh báo mưa', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Đóng chụp ảnh', exact: true }).click();

  // Regression: clicking Map used to throw `orderCooldowns is not defined` and unmount #root.
  availableOverride = [];
  await go('/');
  tileFailure = true;
  await page.getByRole('button', { name: 'Bản đồ', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Không tải được nền bản đồ' }).waitFor();
  tileFailure = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length > 0);
  await page.getByRole('alert').filter({ hasText: 'Không tải được nền bản đồ' }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Quay lại danh sách' }).click();
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.getByRole('button', { name: 'Bản đồ', exact: true }).click();
    await page.getByRole('region', { name: 'Bản đồ đơn hàng' }).waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length > 0);
    assert.ok((await page.locator('.driver-order-map').boundingBox()).height > 500);
    assert.equal(await page.locator('.driver-nav a').count(), 4);
    await page.getByRole('button', { name: 'Quay lại danh sách' }).click();
  }
  await page.getByRole('button', { name: 'Bản đồ', exact: true }).click();

  const mapOrder = { ...pending, _id: 'map-1', orderCode: 'MAP-1', pickupCoordinates: { lat: '10.03', lng: '105.77' } };
  const freshMapOrder = { ...mapOrder, _id: 'map-2', orderCode: 'MAP-2', updatedAt: new Date().toISOString() };
  availableOverride = [mapOrder, freshMapOrder, { ...pending, _id: 'bad-map-1', pickupCoordinates: { lat: 'invalid', lng: '105.77' } }, { ...pending, _id: 'bad-map-2', pickupCoordinates: { lat: 100, lng: 190 } }, { ...pending, _id: 'bad-map-3', pickupCoordinates: { lat: '', lng: '' } }];
  await page.getByRole('button', { name: 'Làm mới đơn' }).click();
  await page.getByText('2 ĐƠN QUANH BẠN').waitFor();
  await page.getByText(/3 đơn chưa có tọa độ hợp lệ/).waitFor();
  assert.equal(await page.locator('[class*="cluster-pin-"]').count(), 1);
  await page.locator('[class*="cluster-pin-"]').click();
  await page.getByText('Đơn 1/2').waitFor();
  await page.getByRole('button', { name: 'Đơn tiếp theo' }).click();
  await page.getByText('Đơn 2/2').waitFor();
  assert.equal(await page.getByRole('button', { name: /ĐỌC ĐƠN HÀNG/ }).isDisabled(), true);
  await page.getByRole('button', { name: '✅ NHẬN ĐƠN NÀY', exact: true }).waitFor({ timeout: 12000 });
  await page.getByRole('button', { name: '✅ NHẬN ĐƠN NÀY', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await page.getByText('1 ĐƠN QUANH BẠN').waitFor();
  assert.equal(freshMapOrder.status, 'ACCEPTED');
  await page.locator('[class*="cluster-pin-"]').click();
  await page.getByText('#MAP-1', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Đóng chi tiết trên bản đồ' }).click();
  await page.getByRole('button', { name: 'Quay lại danh sách' }).click();
  orders.splice(orders.findIndex(order => order._id === 'map-2'), 1);
  availableOverride = null;


  await go('/my-orders');
  await page.getByRole('tab', { name: /Lịch sử/ }).waitFor();
  const statistics = page.getByRole('region', { name: 'Thống kê đơn hàng' });
  await statistics.getByText('Hoạt Động 7 Ngày Qua', { exact: true }).waitFor();
  for (const label of ['Hôm Nay', 'Tuần Này', 'Tháng Này', 'Năm Nay']) assert.equal(await statistics.getByText(label, { exact: true }).count(), 1);
  for (const value of ['18 Đơn', '95 Đơn', '240 Đơn', '1800 Đơn']) assert.equal(await statistics.getByText(value, { exact: true }).count(), 1);
  await screenshot('05-order-statistics-restored');
  await page.getByRole('tab', { name: /Tất cả/ }).click();
  assert.equal(await page.locator('.driver-order-summary').count(), 3);
  await page.getByRole('tab', { name: /Lịch sử/ }).click();
  assert.equal(await page.locator('.driver-order-summary').count(), 2);
  await page.getByLabel('Lọc trạng thái lịch sử').selectOption('CANCELLED');
  assert.equal(await page.locator('.driver-order-summary').count(), 1);
  await page.getByLabel('Lọc trạng thái lịch sử').selectOption('all');
  await page.getByLabel('Tìm đơn hàng').fill('AS-84915');
  assert.equal(await page.locator('.driver-order-summary').count(), 1);
  await page.getByLabel('Tìm đơn hàng').fill('');
  await screenshot('05-order-history');
  await page.getByRole('tab', { name: /Đang giao/ }).click();
  assert.equal(await page.locator('.driver-order-summary').count(), 1);
  await screenshot('05-active-orders');
  await page.getByRole('link', { name: 'Xem chi tiết' }).click();
  await page.getByRole('heading', { name: 'Chi tiết đơn hàng' }).waitFor();
  await page.waitForTimeout(400);
  assert.equal(await page.getByRole('link', { name: 'Chỉ đường', exact: true }).count(), 2);
  assert.equal(await page.getByRole('link', { name: 'Gọi khách', exact: true }).getAttribute('href'), 'tel:0900000001');
  const actionRect = await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).boundingBox();
  assert.ok(actionRect.y >= 0 && actionRect.y + actionRect.height < 844, 'Primary action stays within the viewport');
  assert.equal(await page.getByRole('region', { name: 'Tiến trình đơn hàng' }).count(), 1);
  assert.equal(await page.getByText('LIÊN HỆ GIAO NHẬN', { exact: true }).count(), 0);
  assert.equal(await page.locator('a[href="tel:0900000001"]').count(), 1, 'Delivery phone has a single call action');
  assert.equal(await page.locator('.driver-stop-phone').filter({ hasText: '0900000001' }).count(), 1, 'Phone number stays visible');
  assert.equal(await page.getByText('Phí giao hàng', { exact: true }).count(), 1);
  assert.equal(await page.getByText('Thu hộ (COD)', { exact: true }).count(), 1);
  assert.equal(await page.getByText(common.note, { exact: true }).count(), 1);
  const activeBar = await page.locator('.driver-detail-actions').boundingBox();
  const activeNav = await page.locator('.driver-nav').boundingBox();
  assert.ok(Math.abs(activeBar.y + activeBar.height - activeNav.y) <= 1, 'Action bar sits flush with navigation');
  await screenshot('02-order-detail');
  await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).click();
  await page.getByRole('button', { name: 'Hoàn thành chuyến', exact: true }).click();
  const proofDialog = page.getByRole('dialog', { name: 'Ảnh xác nhận giao hàng' });
  await proofDialog.waitFor();
  const proofSubmit = proofDialog.getByRole('button', { name: 'Gửi ảnh & hoàn thành đơn' });
  assert.equal(await proofSubmit.isDisabled(), true, 'No completion without a photo');
  async function captureProof() {
    await page.getByRole('button', { name: /Chụp ảnh \(\d\/2\)/ }).click();
    await page.waitForFunction(() => document.querySelector('.driver-proof-camera video')?.videoWidth > 0);
    await page.getByRole('button', { name: 'Chụp ảnh', exact: true }).click();
    await page.locator('.driver-proof-camera').waitFor({ state: 'hidden' });
  }
  await captureProof();
  await captureProof();
  assert.equal(await page.getByRole('button', { name: 'Chụp ảnh (2/2)', exact: true }).isDisabled(), true);
  assert.equal(await page.locator('.driver-proof-photos img').count(), 2);
  await page.getByRole('button', { name: 'Xóa ảnh 2' }).click();
  assert.equal(await page.locator('.driver-proof-photos img').count(), 1);
  await captureProof();
  await screenshot('21-delivery-proof-camera');
  completionFailure = true;
  await proofSubmit.click();
  await proofDialog.getByRole('alert').waitFor();
  assert.equal(await page.locator('.driver-proof-photos img').count(), 2, 'Failed upload retains photos for retry');
  assert.equal(orders[0].status, 'PICKED_UP', 'Failed upload does not complete order');
  completionFailure = false;
  await proofSubmit.click();
  await proofDialog.waitFor({ state: 'hidden' });

  await page.getByRole('heading', { name: 'Giao hàng thành công!' }).waitFor();
  await page.waitForTimeout(100);
  assert.equal(await page.locator('#animated-page-scroll-container').evaluate(element => element.scrollTop), 0, 'Completion opens at the top');
  assert.equal(await page.getByText('+8.000 đ', { exact: true }).count(), 1);
  await screenshot('03-order-completed');
  await page.getByRole('button', { name: 'Xem lại chi tiết đơn' }).click();
  await page.getByRole('button', { name: 'Xem xác nhận hoàn thành' }).waitFor();
  assert.equal(await page.locator('.driver-detail-actions').count(), 0, 'No empty white action bar on a completed order');
  await page.getByText('Cập nhật thành công!', { exact: true }).waitFor({ state: 'hidden' });
  await screenshot('19-detail-completed-compact');
  await page.locator('#animated-page-scroll-container').evaluate(el => { el.scrollTop = el.scrollHeight; });
  const finishedNav = await page.locator('.driver-nav').boundingBox();
  const finishedFooter = await page.locator('.driver-detail-footer').boundingBox();
  assert.ok(Math.abs(finishedFooter.height - finishedNav.height) <= 1, 'Read-only footer contains only navigation');
  await screenshot('20-detail-completed-bottom');

  await go('/earnings');
  await page.getByRole('heading', { name: 'THỐNG KÊ DOANH THU' }).waitFor();
  await page.getByText(/650[.]000/).first().waitFor();
  await page.getByRole('heading', { name: 'Thống Kê Điểm Thưởng Tuần' }).waitFor();
  await screenshot('07-revenue-restored');
  debtMode = true;
  await page.getByRole('button', { name: 'Tải Lại Mới' }).click();
  await page.getByRole('button', { name: 'Chọn Bù Điểm Khung Này' }).click();
  await page.getByRole('heading', { name: 'Mã QR Bù Điểm' }).waitFor();
  await page.getByRole('button', { name: 'THANH TOÁN QUA PAYOS' }).waitFor();
  await screenshot('10-debt-payment');
  await page.getByRole('button', { name: 'THANH TOÁN QUA PAYOS' }).click();
  await page.getByRole('button', { name: 'ĐÃ CHUYỂN KHOẢN - GỬI YÊU CẦU' }).waitFor();
  await page.getByRole('button', { name: 'ĐÃ CHUYỂN KHOẢN - GỬI YÊU CẦU' }).click();
  await page.getByRole('heading', { name: 'Mã QR Bù Điểm' }).waitFor({ state: 'hidden' });
  assert.equal(paymentCount, 1);
  assert.equal(manualPaymentCount, 1);
  debtMode = false;
  await page.getByRole('tab', { name: 'Tài khoản', exact: true }).click();
  await page.getByText('435.000 đ', { exact: true }).waitFor();
  await screenshot('04-rewards');
  await page.getByRole('button', { name: 'Rút tiền về ngân hàng', exact: true }).click();
  await screenshot('11-withdraw-form');
  await page.getByPlaceholder('VD: 100.000').fill('100000');
  await page.getByPlaceholder('VD: MBBank, Vietcombank...').fill('MBBank');
  await page.getByPlaceholder('Chỉ nhập số').fill('123456789');
  await page.getByPlaceholder('TÊN KHÔNG DẤU').fill('TAI XE KIEM THU');
  await page.getByRole('button', { name: 'Xác Nhận Đặt Lệnh' }).click();
  await page.getByRole('heading', { name: 'Yêu Cầu Đổi Điểm' }).waitFor({ state: 'hidden' });
  assert.equal(withdrawalCount, 1);
  await page.getByRole('tab', { name: 'Doanh thu', exact: true }).click();
  await page.getByText('ĐIỂM TRỪ CẦN BÙ').waitFor();

  await go('/order/pending-1');
  await page.getByRole('button', { name: 'Nhận đơn này', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).click();
  await go('/');
  await page.getByRole('tab', { name: /Đang giao/ }).click();
  await page.getByRole('button', { name: 'Hoàn thành', exact: true }).click();
  await page.getByRole('dialog', { name: 'Ảnh xác nhận giao hàng' }).waitFor();
  await captureProof();
  await page.getByRole('button', { name: 'Gửi ảnh & hoàn thành đơn' }).click();
  await page.getByRole('dialog', { name: 'Ảnh xác nhận giao hàng' }).waitFor({ state: 'hidden' });
  assert.equal(completedUploads, 2, 'Both Home and Detail use evidence flow');

  await page.getByRole('heading', { name: 'Giao hàng thành công!' }).waitFor();
  assert.equal(pending.status, 'COMPLETED', 'Home completion updates the selected order');

  orders.push({ ...common, _id: 'batch-1', status: 'ACCEPTED', assignedTo: driver._id, serviceType: 'DON_GHEP', batchedDeliveries: [
    { receiverName: 'Điểm một', receiverPhone: '0900000011', deliveryAddress: 'Địa chỉ một', codAmount: 100000, fee: 20000, extraSurcharge: 5000, feePaidBy: 'SENDER' },
    { receiverName: 'Điểm hai', receiverPhone: '0900000012', deliveryAddress: 'Địa chỉ hai', codAmount: 200000, fee: 30000, feePaidBy: 'RECEIVER' },
  ] });
  await go('/order/batch-1');
  assert.equal(await page.locator('.driver-stop').count(), 3);
  const settlements = page.locator('.driver-stop-settlement');
  assert.ok((await settlements.nth(0).innerText()).includes('75.000 đ'), 'Sender-paid batch advance');
  assert.ok((await settlements.nth(1).innerText()).includes('230.000 đ'), 'Receiver-paid batch collection');

  // Distinct payment/contact cases must survive consolidation of the duplicated cards.
  const detailCases = [
    { id: 'sender-fee', serviceType: 'GIAO_HANG', feePaidBy: 'SENDER', deliveryFee: 30000, codAmount: 20000, adminBonus: 0, kpiBonus: 0, items: [], note: '', expected: ['Tài xế thu từ shop', '10.000 đ', '20.000 đ'] },
    { id: 'food-fee', serviceType: 'ALOFOOD', deliveryFee: 30000, codAmount: 0, alofoodDetails: { foodTotal: 120000, cartItems: [{ name: 'Món kiểm thử', quantity: 2, price: 60000 }] }, expected: ['Tiền đồ ăn (khách trả)', '120.000 đ', '150.000 đ'] },
    { id: 'food-sender', serviceType: 'ALOFOOD', feePaidBy: 'SENDER', deliveryFee: 30000, codAmount: 0, alofoodDetails: { foodTotal: 120000 }, expected: ['Shop trả ship', '90.000 đ', '120.000 đ'] },
    { id: 'zero-sender', serviceType: 'GIAO_HANG', feePaidBy: 'SENDER', deliveryFee: 30000, codAmount: 0, expected: ['Shop trả ship', 'Tài xế thu từ shop', '30.000 đ'] },
    { id: 'purchase-fee', serviceType: 'MUA_HO', deliveryFee: 35000, purchaseDetails: { estimatedTotal: 80000 }, receiverPhone2: '0900000003', expected: ['Giá trị hàng hóa (tạm ứng)', '80.000 đ', 'Đã cộng phí mua hộ: 5.000 đ'] },
    { id: 'ride-fee', serviceType: 'DAT_XE', subServiceType: 'LAI_HO_OTO', deliveryFee: 100000, codAmount: 0, rideDetails: { surcharge: 20000, vehicleClass: '7 chỗ' }, expected: ['Cước xe', '120.000 đ', 'Đã cộng phí phụ/lái hộ: 20.000 đ'] },
    { id: 'dispatch-fee', serviceType: 'DIEU_PHOI', subServiceType: 'NAP_TIEN', deliveryFee: 30000, codAmount: 0, financialDetails: { bankName: 'Ngân hàng kiểm thử', bankAccount: '123456789', transactionAmount: 200000 }, expected: ['Phí thợ', '30.000 đ'] },
    { id: 'extras-fee', serviceType: 'GIAO_HANG', deliveryFee: 30000, codAmount: 350000, packageDetails: { bulkyFee: 10000, weight: 3, isFragile: true }, extraSurcharge: 5000, expected: ['45.000 đ', '395.000 đ', 'Đã cộng phí cồng kềnh: 10.000 đ', 'Đã cộng phụ thu thêm: 5.000 đ'] },
  ];
  for (const item of detailCases) {
    orders.push({ ...common, ...item, _id: item.id, status: 'COMPLETED', assignedTo: driver._id });
    await go('/order/' + item.id);
    const payment = page.getByRole('region', { name: 'Chi phí và thanh toán' });
    for (const text of item.expected) assert.ok((await payment.innerText()).includes(text), `${item.id}: ${text}`);
    assert.equal(await page.locator('.driver-detail-actions').count(), 0);
    if (item.id === 'purchase-fee') assert.equal(await page.locator('a[href="tel:0900000003"]').count(), 1);
    if (item.id === 'dispatch-fee') {
      assert.equal(await page.locator('a[href="tel:0900000000"]').count(), 1);
      await page.getByText('Ngân hàng kiểm thử', { exact: true }).waitFor();
    }
    if (item.id === 'sender-fee') assert.equal(await page.getByText('THÔNG TIN CHUYẾN', { exact: true }).count(), 0, 'Do not show an empty trip card');
  }
  await go('/order/cancelled-1');
  assert.equal(await page.locator('.driver-detail-actions').count(), 0);

  walletFailure = true;
  await go('/earnings?tab=wallet');
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Rút tiền về ngân hàng', exact: true }).isDisabled(), true);
  walletFailure = false;
  myOrdersFailure = true;
  await go('/my-orders');
  await page.getByRole('alert').waitFor();
  myOrdersFailure = false;

  for (const width of [320, 390, 440, 768]) {
    await page.setViewportSize({ width, height: width === 440 ? 956 : 844 });
    for (const route of ['/', '/my-orders', '/earnings', '/earnings?tab=wallet', '/profile', '/order/active-1']) {
      await go(route);
      const overflow = await page.evaluate(() => [...document.querySelectorAll('#root, #animated-page-scroll-container, .driver-content')].some(element => element.scrollWidth > element.clientWidth + 1));
      assert.equal(overflow, false, `Horizontal overflow: ${route} at ${width}`);
      if (route === '/' && [320, 440].includes(width)) {
        await screenshot(`18-home-compact-${width}`);
        await page.getByRole('button', { name: 'Bản đồ', exact: true }).click();
        await page.getByRole('region', { name: 'Bản đồ đơn hàng' }).waitFor();
        const bounds = await page.locator('.driver-order-map').boundingBox();
        assert.ok(bounds.height > 400, 'Map retains room on small screens');
        await page.getByRole('button', { name: 'Quay lại danh sách' }).click();
      }
      if (route === '/profile' && width === 320) {
        await page.locator('.driver-tier-card').scrollIntoViewIfNeeded();
        await screenshot('14-profile-tier-320');
        assert.ok(await page.locator('.driver-tier-card').evaluate(element => element.scrollWidth <= element.clientWidth + 1));
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { localStorage.removeItem('driver_token'); localStorage.removeItem('driver_info'); sessionStorage.setItem('qa_anonymous', 'true'); });
  await page.goto(base + '/login');
  await page.getByRole('button', { name: 'Đăng Nhập', exact: true }).waitFor();
  await page.locator('#splash-screen').waitFor({ state: 'hidden' });
  assert.equal(await page.getByPlaceholder('Nhập số điện thoại').count(), 1);
  assert.equal(await page.getByPlaceholder('Nhập mật khẩu').count(), 1);
  await screenshot('12-login');
  await page.getByRole('link', { name: 'Đăng ký làm đối tác' }).click();
  await page.getByRole('heading', { name: 'Đăng ký Đối tác' }).waitFor();
  for (const name of ['name', 'phone', 'vehicleType', 'licensePlate', 'password']) assert.equal(await page.locator(`[name="${name}"]`).count(), 1);
  await page.waitForTimeout(400);
  await screenshot('13-register');
  await page.getByRole('link', { name: 'Đăng nhập ngay' }).click();
  await page.getByRole('button', { name: 'Đăng Nhập', exact: true }).waitFor();
  await page.goto(base + '/privacy-policy');
  await page.getByRole('heading', { name: /6. Trung Tâm Hỗ Trợ/ }).scrollIntoViewIfNeeded();
  assert.ok(await page.locator('.driver-privacy').evaluate(element => element.scrollTop > 0), 'Privacy policy can scroll to support details');
  assert.deepEqual(errors, [], 'No uncaught browser errors');
  const result = { passed: true, viewportWidths: [320, 390, 440, 768], checks: ['offline / online', 'history tabs / search / cancelled filter', 'call and maps links', 'accept / pickup / complete from detail and home', 'receipt / view detail / visible action / scroll reset', 'batch order settlement', 'wallet / withdrawal / revenue', 'API error states', 'horizontal overflow', 'uncaught errors', 'profile navigation / order statistics / all filter / revenue overview / single contact actions / progress'], screenshots: fs.readdirSync(output).filter(name => name !== 'failure.png'), apiMode: 'mocked; no live API writes' };
  result.checks.push('camera capture / max two / remove and recapture / multipart payload below 1 MB / failed upload retry / Home and Detail require photos', 'deduplicated detail / visible phone numbers / single notes and fee summary / settlement variants / no empty footer / flush active actions', 'profile save payload / all fields / terms and support / logout and deletion cancel', 'compact header / stacked schedule and rain / shared Tet backdrop', 'map empty / reopen / invalid coordinates / clusters / countdown / accept / failed tiles and retry', 'weekly schedule', 'debt payment / PayOS fallback / manual request payload', 'login and registration forms / privacy content');
  fs.writeFileSync(path.join(__dirname, 'redesign-results.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
