const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tan Loc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const {setup}=require('./ui-fixtures.cjs');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-proxy-server']});const results=[];
 for(const [width,height,reducedMotion] of [[320,740,'no-preference'],[390,844,'no-preference'],[844,390,'no-preference'],[390,844,'reduce']]){
  const context=await browser.newContext({viewport:{width,height},reducedMotion});await setup(context,{guest:true});const page=await context.newPage();
  let release;const held=new Promise(r=>release=r);
  await page.route('**/assets/index-*.js',async route=>{await held;await route.fallback()});
  await page.goto('https://customer-ui.test',{waitUntil:'commit'});await page.locator('.splash-logo').waitFor();
  assert.equal(await page.locator('.splash-flowers i').count(),14);
  const first=await page.locator('.splash-flowers i').first().evaluate(e=>getComputedStyle(e).transform);await page.waitForTimeout(250);
  const second=await page.locator('.splash-flowers i').first().evaluate(e=>getComputedStyle(e).transform);
  if(reducedMotion==='reduce')assert.equal(await page.locator('.splash-flowers').evaluate(e=>getComputedStyle(e).display),'none');else assert.notEqual(first,second);
  const logo=await page.locator('.splash-logo').boundingBox();assert(logo.x>=0&&logo.y>=0&&logo.x+logo.width<=width&&logo.y+logo.height<=height);
  await page.screenshot({path:path.join(__dirname,`screenshots/customer-refresh/splash-${width}-${reducedMotion}.png`)});
  release();await page.locator('#splash-screen').waitFor({state:'detached',timeout:12000});assert(await page.locator('.home-service').count()>0);
  results.push({width,height,reducedMotion,passed:true});await context.close();
 }
 await browser.close();fs.writeFileSync(path.join(__dirname,'ui-splash-results.json'),JSON.stringify(results,null,2));console.log('4 splash scenarios passed: portrait, narrow, landscape, reduced motion and transition.');
})().catch(e=>{console.error(e);process.exit(1)});
