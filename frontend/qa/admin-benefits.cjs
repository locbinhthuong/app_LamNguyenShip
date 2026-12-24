const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tan Loc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-proxy-server']});try{
 const ctx=await browser.newContext({viewport:{width:1280,height:900}});await ctx.addInitScript(()=>localStorage.setItem('admin_token','fixture'));const requests=[];
 await ctx.route('**/*',route=>{const u=new URL(route.request().url());if(u.hostname==='admin-ui.test'){const root=path.resolve('admin-app/dist');let file=path.resolve(root,'.'+u.pathname);if(!path.extname(file))file=path.join(root,'index.html');if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.abort();return route.fulfill({body:fs.readFileSync(file),contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[path.extname(file)]||'application/octet-stream'})}
 if(!u.pathname.startsWith('/api/'))return route.abort();const body=route.request().postDataJSON();requests.push({path:u.pathname,body});let data=[];
 if(u.pathname==='/api/vouchers/admin')data=body?{...body,_id:'voucher-test'}:[];
 if(u.pathname==='/api/auth/admin/me')data={_id:'fixture',name:'Test Admin',role:'SUPER_ADMIN'};
 if(u.pathname.startsWith('/api/config/'))data={value:u.pathname.endsWith('REGION_CONFIG')?[]:u.pathname.endsWith('PARCEL_PRICING_CONFIG')?(body?.value||{rules:[]}):{}};
 return route.fulfill({json:{success:true,data}})});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('https://admin-ui.test/settings');await page.getByRole('button',{name:'Thêm mức cồng kềnh'}).click();const section=page.getByRole('region',{name:'Phụ phí loại hàng'});
 for(const [label,value] of [['Tên mức 1','Hàng nhỏ'],['Dài tối đa (cm)','50'],['Rộng tối đa (cm)','40'],['Cao tối đa (cm)','30'],['Nặng tối đa (kg)','10'],['Phụ phí (đ)','15000']])await section.getByLabel(label,{exact:true}).fill(value);
 await page.getByRole('button',{name:'Lưu phụ phí loại hàng'}).click();await page.getByText('Đã lưu bảng phụ phí. Đơn mới sẽ áp dụng mức mới.').waitFor();assert.equal(requests.find(r=>r.body?.value?.rules?.length).body.value.rules[0].fee,'15000');assert.deepEqual(errors,[]);console.log('PASS admin parcel pricing save');
 const vouchers=page.getByRole('region',{name:'Quản lý voucher'});
 for(const [label,value] of [['Mã voucher','SHIP10'],['Tên ưu đãi','Giảm ship thử'],['Giá trị giảm','10000'],['Bắt đầu','2026-12-01T00:00'],['Kết thúc','2027-01-01T00:00']])await vouchers.getByLabel(label,{exact:true}).fill(value);
 await vouchers.getByLabel('Bạc',{exact:true}).uncheck();await vouchers.getByRole('button',{name:'Lưu voucher'}).click();await vouchers.getByText('Đã lưu voucher. Đơn đã áp mã giữ điều kiện tại thời điểm đặt.').waitFor();const saved=requests.find(r=>r.path==='/api/vouchers/admin'&&r.body).body;assert.equal(saved.active,false);assert(!saved.tiers.includes('SILVER'));assert.equal(Number(saved.value),10000);console.log('PASS admin voucher save');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
