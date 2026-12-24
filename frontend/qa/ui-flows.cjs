const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tan Loc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const {setup}=require('./ui-fixtures.cjs');
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
const base='https://customer-ui.test', results=[], out=path.join(__dirname,'screenshots/customer-refresh');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-proxy-server']});
 async function test(name,url,fn,options={}){
  const ctx=await browser.newContext({viewport:{width:390,height:844},permissions:['geolocation'],geolocation:{latitude:8.989,longitude:105.195},...options.context});
  const mock=await setup(ctx,options);const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  try {await page.goto(base+url);await page.waitForTimeout(1800);await fn(page,mock,ctx);assert.deepEqual(errors,[]);results.push({name,passed:true});}
  catch(e){await page.screenshot({path:path.join(out,'FAILED-'+name+'.png')}).catch(()=>{});results.push({name,passed:false,error:e.message});}
  await ctx.close();console.log(name,results.at(-1).passed?'PASS':'FAIL');
 }
 for(const payer of ['RECEIVER','SENDER']) await test('delivery-'+payer,'/customer/book/GIAO_HANG',async(page,mock)=>{
  await page.getByPlaceholder('Nhập địa chỉ giao hoặc chừa trống...').fill('Địa chỉ kiểm thử');
  await page.getByPlaceholder('Tiền thu hộ (nếu có)...').fill('100000');
  await page.getByPlaceholder('Phụ phí bốc vác, chờ lâu...').fill('5000');
  await page.getByPlaceholder('SĐT Khách nhận').fill('0900000001');
  await page.getByPlaceholder('Tên người nhận (Tuỳ chọn)').fill('Người nhận kiểm thử');
  await page.locator(`label:has(input[value="${payer}"])`).click();
  const submit=page.getByRole('button',{name:'TẠO ĐƠN GIAO HÀNG',exact:true});await submit.scrollIntoViewIfNeeded();
  const box=await submit.boundingBox(),nav=await page.locator('.app-bottom-nav').boundingBox();assert(box.y+box.height<=nav.y+1,'Submit hidden under navigation');
  await submit.click();await page.waitForURL('**/customer/order/qa-order');
  const sent=mock.requests.find(r=>r.method==='POST'&&r.path==='/orders/customer').body;
  assert.equal(sent.feePaidBy,payer);assert.equal(sent.codAmount,100000);assert.equal(sent.extraSurcharge,5000);assert.equal(sent.receiverPhone,'0900000001');assert.equal(sent.serviceType,'GIAO_HANG');assert.equal(sent.deliveryAddress,'Địa chỉ kiểm thử');
 });
 await test('ride-options','/customer/book/DAT_XE',async(page,mock)=>{
  await page.getByRole('button',{name:'Lái Hộ Xe Máy',exact:true}).click();await page.getByRole('button',{name:'Xe Số',exact:true}).click();
  await page.getByPlaceholder('Nhập địa chỉ đến...').fill('Điểm đến kiểm thử');
  await page.getByRole('button',{name:/TÌM TÀI XẾ LÁI HỘ NGAY/}).click();await page.waitForURL('**/customer/order/qa-order');
  const sent=mock.requests.find(r=>r.method==='POST'&&r.path==='/orders/customer').body;assert.equal(sent.subServiceType,'LAI_HO_XE_MAY');assert.equal(sent.rideDetails.vehicleClass,'XE_SO');
 });
 await test('purchase','/customer/book/MUA_HO',async(page,mock)=>{
  await page.locator('textarea').fill('Mua bánh và sữa kiểm thử');await page.getByRole('button',{name:'GỞI ĐƠN MUA HỘ'}).click();await page.waitForURL('**/customer/order/qa-order');
  const sent=mock.requests.find(r=>r.method==='POST'&&r.path==='/orders/customer').body;assert.equal(sent.serviceType,'MUA_HO');assert.equal(sent.note,'Mua bánh và sữa kiểm thử');assert.equal(sent.purchaseFeeIncluded,true);
 });
 await test('coordination','/customer/book/DIEU_PHOI',async(page,mock)=>{
  assert.equal(await page.locator('a[href="tel:0765120777"]').count(),2); // sidebar and current form
  await page.getByRole('button',{name:'Nạp Tiền (CK)',exact:true}).click();
  await page.getByPlaceholder('Tên Ngân Hàng (VD: VCB)').fill('VCB');await page.getByPlaceholder('Tên Chủ Tài Khoản').fill('NGUYEN MINH AN');await page.getByPlaceholder('Số Tài Khoản', {exact:true}).fill('123456789');await page.locator('input[name="transactionAmount"]').fill('50000');
  await page.getByRole('button',{name:'GỞI YÊU CẦU ĐIỀU PHỐI'}).click();await page.waitForURL('**/customer/order/qa-order');
  const sent=mock.requests.find(r=>r.method==='POST'&&r.path==='/orders/customer').body;assert.equal(sent.serviceType,'DIEU_PHOI');assert.equal(sent.subServiceType,'NAP_TIEN');
 });
 await test('location-picker','/',async page=>{
  await page.locator('.home-location').click();await page.waitForFunction(()=>document.querySelector('.location-picker')?.innerText.includes('Chợ Đầm Dơi'));await page.screenshot({path:path.join(out,'location-picker.png')});await page.getByRole('button',{name:'XÁC NHẬN ĐIỂM NÀY'}).click();assert.equal(await page.locator('.location-picker').count(),0);assert.match(await page.locator('.home-location').innerText(),/Đầm Dơi/);
 });
 await test('food-search-category','/alofood',async(page,mock)=>{
  await page.getByRole('button',{name:'Trà Sữa',exact:true}).click();await page.getByPlaceholder('Tìm quán ăn, món ăn...').fill('Bếp');await page.waitForTimeout(700);assert(mock.requests.filter(r=>r.path==='/alofood/restaurants').length>=2);
  await page.locator('.food-restaurant').click();await page.waitForURL('**/alofood/restaurant/qa-shop');
 });
 await test('food-cart-checkout','/alofood/restaurant/qa-shop',async(page,mock)=>{
  await page.locator('button:has(svg.lucide-plus)').first().click();
  assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('alofood_cart_qa-shop'))['qa-item']),2);
  await page.locator('.food-action-bar').getByText('Thanh Toán',{exact:true}).click();await page.waitForURL('**/alofood/checkout/qa-shop');await page.waitForTimeout(800);
  const submit=page.getByRole('button',{name:/Đặt món \(Tiền mặt\)/});const box=await submit.boundingBox(),nav=await page.locator('.app-bottom-nav').boundingBox();assert(box.y+box.height<=nav.y,'Checkout CTA overlaps navigation');
  await submit.click();await page.waitForURL('**/customer/order/qa-order');const sent=mock.requests.find(r=>r.path==='/alofood/order').body;assert.equal(sent.cartItems[0].quantity,2);assert.equal(sent.foodTotal,70000);assert.equal(sent.totalAmount,90000);
 });
 await test('shop-navigation','/shop',async page=>{
  assert.equal(await page.locator('.app-bottom-nav button').count(),6);await page.locator('.app-bottom-nav').getByRole('button',{name:'Thống kê',exact:true}).click();await page.waitForURL('**/shop/statistics');await page.getByRole('button',{name:'AloFood',exact:true}).click();await page.getByRole('button',{name:'Theo Tuần',exact:true}).click();
 },{shop:true});
 await test('shop-menu-create','/shop/menu',async(page,mock)=>{
  await page.getByRole('button',{name:'Thêm Món Mới'}).click();await page.getByPlaceholder('VD: Trà sữa trân châu').fill('Món kiểm thử');await page.getByPlaceholder('VD: 35000').fill('25000');await page.locator('select').selectOption('Cơm');await page.getByRole('button',{name:'Thêm Món Này'}).click();await page.waitForTimeout(300);
  const sent=mock.requests.find(r=>r.method==='POST'&&r.path==='/merchant/menu').body;assert.equal(sent.name,'Món kiểm thử');assert.equal(Number(sent.price),25000);
 },{shop:true});
 await test('shop-order-accept','/shop/orders',async(page,mock)=>{
  page.on('dialog',d=>d.accept());await page.getByRole('button',{name:'Nhận đơn',exact:true}).click();await page.waitForTimeout(250);assert(mock.requests.some(r=>r.method==='PUT'&&r.path==='/merchant/orders/qa-food-order/accept'));
 },{shop:true});
 await test('guest-login-gate','/',async page=>{await page.getByRole('button',{name:/Giao hàng Giao nhanh/}).click();await page.waitForURL('**/login');},{guest:true});
 for(const width of [320,440,1280]) await test('responsive-'+width,'/',async page=>{
  await page.screenshot({path:path.join(out,`home-${width}.png`)});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(width<768)for(const el of await page.locator('.app-bottom-nav button').all()){const b=await el.boundingBox();assert(b.width>=44&&b.height>=44)}
 },{context:{viewport:{width,height:width===1280?900:844}}});
 await browser.close();fs.writeFileSync(path.join(__dirname,'ui-flow-results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));if(results.some(r=>!r.passed))process.exitCode=1;
})().catch(e=>{console.error(e);process.exit(1)});
