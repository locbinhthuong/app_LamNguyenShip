const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tan Loc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const {setup}=require('./ui-fixtures.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-proxy-server']});
 try { for(const [shop,url] of [[false,'/customer/book/GIAO_HANG'],[true,'/shop/book/delivery'],[true,'/shop/book/pickup']]) {
  const ctx=await browser.newContext({viewport:{width:390,height:844},permissions:['geolocation'],geolocation:{latitude:8.989,longitude:105.195}});
  const {requests}=await setup(ctx,{shop}); const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('https://customer-ui.test'+url); await page.locator('.parcel-selector').waitFor();
  const map=await page.locator('.delivery-map').boundingBox(),addresses=await page.locator('.delivery-addresses').boundingBox();assert(addresses.y>=map.y+map.height-1,'address fields obscure map');
  await page.getByRole('radio',{name:/Bánh kem/}).check(); await page.getByText('Phụ phí loại hàng: 5.000đ',{exact:true}).waitFor();
  await page.getByRole('radio',{name:/Bó hoa/}).check();assert.equal(await page.locator('input[name=parcelKind]:checked').count(),1);
  await page.getByRole('radio',{name:'Cồng kềnh',exact:true}).check();
  for(const [label,value] of [['Dài (cm)','40'],['Rộng (cm)','20'],['Cao (cm)','20'],['Nặng (kg)','8']]) await page.getByLabel(label,{exact:true}).fill(value);
  await page.getByText('Phụ phí loại hàng: 12.000đ',{exact:true}).waitFor();
  await page.getByRole('radio',{name:/Bánh kem/}).check();await page.getByText('Phụ phí loại hàng: 5.000đ',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Dài (cm)',{exact:true}).count(),0);
  await page.getByPlaceholder('Nhập địa chỉ giao hoặc chừa trống...').fill('Địa chỉ thử');
  await page.getByPlaceholder(url.endsWith('pickup')?'Tài xế ứng trước...':'Tiền thu hộ (nếu có)...').fill('100000');
  if(url.endsWith('pickup')) await page.getByPlaceholder('Nhập địa chỉ lấy hàng...').fill('Điểm lấy thử');
  await page.getByPlaceholder(url.endsWith('pickup')?'SĐT Nơi lấy hàng (Bắt buộc)':'SĐT Khách nhận').fill('0900000001');
  fs.mkdirSync('frontend/qa/screenshots/benefits',{recursive:true});await page.locator('.delivery-map').scrollIntoViewIfNeeded();await page.screenshot({path:`frontend/qa/screenshots/benefits/parcel-${shop?'shop-'+url.split('/').at(-1):'customer'}.png`});
  await page.getByRole('button',{name:/TẠO ĐƠN/}).click();await page.waitForURL(`**/${shop?'shop':'customer'}/order/qa-order`);
  const sent=requests.find(r=>r.method==='POST'&&r.path==='/orders/customer').body;assert.equal(sent.packageDetails.kind,'CAKE');assert.equal(sent.packageDetails.bulkyFee,5000);assert.equal(sent.codAmount,100000);assert.deepEqual(errors,[]);console.log('PASS',url);await ctx.close();
 } }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
