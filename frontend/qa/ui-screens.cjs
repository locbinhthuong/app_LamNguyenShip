const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tan Loc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const {setup}=require('./ui-fixtures.cjs');
const fs=require('fs'), path=require('path');
const out=path.join(__dirname,'screenshots/customer-refresh'); fs.mkdirSync(out,{recursive:true});
const base=process.env.QA_BASE || 'https://customer-ui.test';
const routes=[['home','/'],['delivery','/customer/book/GIAO_HANG'],['ride','/customer/book/DAT_XE'],['purchase','/customer/book/MUA_HO'],['coordination','/customer/book/DIEU_PHOI'],['food','/alofood'],['restaurant','/alofood/restaurant/qa-shop'],['checkout','/alofood/checkout/qa-shop'],['activity','/customer/activity'],['order','/customer/order/qa-order'],['notifications','/customer/notifications'],['profile','/customer/profile'],['shop','/shop'],['shop-orders','/shop/orders'],['shop-statistics','/shop/statistics'],['shop-activity','/shop/activity'],['shop-notifications','/shop/notifications'],['shop-profile','/shop/profile'],['shop-menu','/shop/menu'],['shop-delivery','/shop/book/delivery'],['shop-pickup','/shop/book/pickup'],['shop-batched','/shop/book/batched'],['login','/login'],['register','/register']];
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-proxy-server']});const results=[];
 for(const [name,url] of routes){
  const context=await browser.newContext({viewport:{width:390,height:844},geolocation:{latitude:8.989,longitude:105.195},permissions:['geolocation'],reducedMotion:'reduce'});
  const mock=await setup(context,{shop:name.startsWith('shop'),guest:['login','register'].includes(name)});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+url,{waitUntil:'domcontentloaded'});await page.waitForTimeout(2300);
  await page.screenshot({path:path.join(out,name+'.png')});
  const metrics=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,rootChildren:document.querySelector('#root').childElementCount,text:document.body.innerText.slice(0,200),nav:[...document.querySelectorAll('.app-bottom-nav button')].map(b=>b.innerText),visibleOverflow:[...document.querySelectorAll('input,textarea,button')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0 && r.left<innerWidth && r.top>=0 && r.top<innerHeight && r.right>innerWidth+2}).length}));
  results.push({name,url:page.url(),errors,unexpected:mock.unexpected,...metrics});await context.close();
 }
 await browser.close();fs.writeFileSync(path.join(__dirname,'ui-screen-results.json'),JSON.stringify(results,null,2)); console.log(JSON.stringify(results.map(({name,errors,scrollWidth,width,visibleOverflow,unexpected})=>({name,errors,overflow:scrollWidth>width,visibleOverflow,unexpected})),null,2));
})().catch(e=>{console.error(e);process.exit(1)});
