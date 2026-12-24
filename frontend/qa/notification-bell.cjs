const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tan Loc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const {setup}=require('./ui-fixtures.cjs');const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true,args:['--no-proxy-server']});try{for(const shop of [false,true])for(const width of [320,390]){
 const c=await b.newContext({viewport:{width,height:844},reducedMotion:'reduce'});await setup(c,{shop});let events=[];
 await c.route('**/api/orders/customer/notifications*',r=>r.fulfill({json:{success:true,data:events}}));
 const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('https://customer-ui.test'+(shop?'/shop':'/'));await p.locator('.customer-bell').waitFor();
 assert.equal(await p.locator('.customer-brand-logo').count(),1);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 events=[{_id:'notice-1',orderId:'qa-order',title:'Đơn thử',message:'Đã lấy hàng',status:'PICKED_UP',createdAt:new Date().toISOString()}];await p.evaluate(e=>window.dispatchEvent(new CustomEvent('customer_order_notification',{detail:e})),events[0]);await p.locator('.customer-bell .notification-dot').waitFor();await p.locator('.customer-bell').click();await p.getByRole('region',{name:'Thông báo nhanh'}).getByText('Đã lấy hàng',{exact:true}).waitFor();assert.equal(await p.locator('.customer-bell .notification-dot').count(),0);assert.equal(await p.locator('.app-bottom-nav .notification-dot').count(),0);
 const box=await p.locator('.customer-mini-feed').boundingBox();assert(box.x>=0&&box.x+box.width<=width+1);fs.mkdirSync('frontend/qa/screenshots/benefits',{recursive:true});await p.screenshot({path:`frontend/qa/screenshots/benefits/bell-${shop?'shop':'customer'}-${width}.png`});
 await p.getByRole('button',{name:'Đơn thử Đã lấy hàng'}).click();await p.waitForURL(`**/${shop?'shop':'customer'}/order/qa-order`);assert.deepEqual(errors,[]);console.log('PASS bell',shop,width);await c.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
