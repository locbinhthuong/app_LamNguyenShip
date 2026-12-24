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
  let availableFailure = false;
  let availableDelay = 0;
  let rainFailure = false;
  let rainEnabled = false;
  let rainPosts = 0;
  const rainIds = [];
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
      if (endpoint === '/api/orders/available' && availableDelay) await new Promise(resolve => setTimeout(resolve, availableDelay));
      if (endpoint === '/api/drivers/rain-reports') {
        const body = route.request().postDataBuffer();
        const count = (body.toString('latin1').match(/name="photos"/g) || []).length;
        assert.ok(count >= 1 && count <= 2);
        assert.ok(body.length < 1024 * 1024);
        rainPosts++;
        rainIds.push(route.request().headers()['x-request-id']);
        return route.fulfill({ status: rainFailure ? 500 : 200, json: { success: !rainFailure, message: rainFailure ? 'Fixture upload failure' : 'Fixture rain sent', data: { reportId: 'rain-fixture' } } });
      }

      if (endpoint === '/api/orders/available' && availableFailure) return route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({success:false,message:'Fixture available failure'})});
      if (endpoint === '/api/auth/driver/me') {
        if (route.request().method() === 'PUT') { profileSaveCount++; Object.assign(driver, route.request().postDataJSON()); }
        data = driver;
      }
      else if (endpoint === '/api/auth/driver/status') { driver.isOnline = route.request().postDataJSON().isOnline; data = driver; }
      else if (endpoint === '/api/orders/available') data = driver.isOnline ? (availableOverride === null ? (pending.status === 'PENDING' ? [pending] : []) : availableOverride.filter(order => order.status === 'PENDING')) : [];
      else if (endpoint === '/api/orders/my') {
        if (myOrdersFailure) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Lỗi tải đơn kiểm thử' }) });
        const sorted = [...orders].sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt));
        const limit = url.searchParams.get('limit');
        data = limit === 'all' ? sorted : sorted.slice(0, Number(limit) || 1000);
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
      else if (endpoint === '/api/config/RAIN_SURCHARGE_CONFIG') data = { value: { isEnabled: rainEnabled, amount: 5000 } };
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
  const screenshot = async name => { await page.waitForTimeout(350); return page.screenshot({ path: path.join(output, `${name}.png`), fullPage: false }); };

  const results = [];
  driver.isOnline = true;
  for (const status of ['ACCEPTED', 'PICKED_UP', 'DELIVERING']) {
    orders[0].status = status;
    await go('/');
    await page.getByRole('tab', {name:'Đang giao (1)',exact:true}).click();
    await page.getByText('AS-84920',{exact:true}).waitFor();
    results.push('Cold start restores '+status);
  }
  await go('/my-orders');
  assert.equal(await page.getByRole('tab',{name:'Đang giao (1)',exact:true}).getAttribute('aria-selected'),'true');
  await page.getByText('#AS-84920',{exact:true}).waitFor();
  results.push('My Orders opens active orders by default');
  availableFailure = true;
  for (const route of ['/', '/my-orders']) {
    await go(route);
    if (route === '/') await page.getByRole('tab',{name:'Đang giao (1)',exact:true}).click();
    await page.getByText(route === '/' ? 'AS-84920' : '#AS-84920',{exact:true}).waitFor();
    results.push(route+' keeps owned order when available API fails');
  }
  availableFailure = false;
  availableDelay = 6000;
  await go('/');
  await page.getByRole('tab',{name:'Đang giao (1)',exact:true}).click();
  await page.getByText('AS-84920',{exact:true}).waitFor({timeout:1500});
  results.push('Slow available API does not delay displaying owned orders');
  availableDelay = 0;
  orders.push(...Array.from({length:45},(_,i)=>({...common,_id:'newer-'+i,orderCode:'DONE-'+i,assignedTo:driver._id,status:'COMPLETED',createdAt:new Date(Date.now()-i*60000).toISOString()})));
  await go('/');
  await page.getByRole('tab',{name:'Đang giao (1)',exact:true}).click();
  await page.getByText('AS-84920',{exact:true}).waitFor();
  results.push('Old-created active order remains visible beyond 40 recent orders');
  myOrdersFailure = true;
  await page.evaluate(()=>window.dispatchEvent(new Event('driver_refresh_orders_data')));
  await page.getByRole('alert').filter({hasText:'Không tải được đơn đang giữ'}).waitFor();
  await page.getByText('AS-84920',{exact:true}).waitFor();
  await go('/');
  await page.getByRole('tab',{name:'Đang giao (0)',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Không tải được đơn đang giữ'}).waitFor();
  assert.equal(await page.getByText('Chưa có đơn đang giao',{exact:true}).count(),0);
  myOrdersFailure = false;
  await page.getByRole('button',{name:'Thử lại',exact:true}).click();
  await page.getByText('AS-84920',{exact:true}).waitFor();
  results.push('Owned API failure retains existing list, cold start shows error, retry restores it');
  await go('/my-orders');
  orders[0].status='COMPLETED';
  await page.evaluate(()=>window.dispatchEvent(new Event('driver_refresh_orders_data')));
  await page.getByRole('tab',{name:'Đang giao (0)',exact:true}).waitFor();
  orders[0].status='PICKED_UP';
  await page.evaluate(()=>window.dispatchEvent(new Event('driver_force_assigned')));
  await page.getByText('#AS-84920',{exact:true}).waitFor();
  results.push('Realtime refresh and assignment synchronize My Orders');
  await go('/');
  await page.getByRole('button',{name:'Báo mưa',exact:true}).click();
  await page.getByRole('heading',{name:'Chụp ảnh báo mưa'}).waitFor();
  const submit=page.getByRole('button',{name:'Gửi ảnh & báo mưa',exact:true});
  assert.equal(await submit.isDisabled(),true);
  await page.evaluate(()=>{window.realCamera=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('Fixture denied','NotAllowedError'));});
  await page.getByRole('button',{name:'Chụp ảnh (0/2)',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Chưa được cấp quyền camera'}).waitFor();
  assert.equal(rainPosts,0);
  await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=window.realCamera;});
  const capture=async()=>{
    await page.getByRole('button',{name:/^Chụp ảnh \(/}).click();
    await page.waitForFunction(()=>document.querySelector('.driver-proof-camera video')?.videoWidth>0);
    await page.getByRole('button',{name:'Chụp ảnh',exact:true}).click();
  };
  await capture(); await capture();
  assert.equal(await page.getByRole('button',{name:'Chụp ảnh (2/2)',exact:true}).isDisabled(),true);
  await screenshot('rain-capture-two');
  rainFailure=true;
  await submit.click();
  await page.getByRole('alert').filter({hasText:'Fixture upload failure'}).waitFor();
  assert.equal(await page.locator('.driver-proof-photos img').count(),2);
  rainFailure=false;
  await submit.click();
  await page.getByRole('button',{name:'Đã báo mưa',exact:true}).waitFor();
  assert.equal(rainPosts,2); assert.equal(rainIds[0],rainIds[1]);
  results.push('Rain: permission retry, mandatory 1–2 fresh photos, retained on network failure, same retry ID');
  rainEnabled=true;
  await go('/');
  await page.getByRole('button',{name:/Đang mưa/}).click();
  await page.getByRole('heading',{name:'Chụp ảnh báo mưa'}).waitFor();
  await page.getByRole('button',{name:'Đóng chụp ảnh',exact:true}).click();
  results.push('Rain evidence can be sent while the global rain surcharge is already enabled');
  rainEnabled=false;
  orders[0].status='COMPLETED';
  await go('/');
  assert.equal(await page.getByRole('button',{name:'Báo mưa',exact:true}).isDisabled(),true);
  results.push('Rain unavailable without active orders');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,checks:results},null,2));
  fs.writeFileSync(path.join(__dirname,'order-visibility-rain-results.json'),JSON.stringify({passed:true,checks:results},null,2));
  await browser.close();
})().catch(err=>{console.error(err);process.exit(1)});
