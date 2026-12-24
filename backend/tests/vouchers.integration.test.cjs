const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const mongoose=require('mongoose'),{MongoMemoryServer}=require('mongodb-memory-server');
test('voucher pricing, unchanged principal and driver subsidy recovery',{timeout:120000},async t=>{
 const push=require.resolve('../utils/notification');require.cache[push]={id:push,filename:push,loaded:true,exports:{sendNotification:async()=>{},sendMultipleNotifications:async()=>{}}};
 const distance=require.resolve('../utils/distance');require.cache[distance]={id:distance,filename:distance,loaded:true,exports:{getDrivingDistance:async()=>({distanceKm:3,routeLine:[]})}};
 const mongo=await MongoMemoryServer.create({binary:{downloadDir:path.resolve(__dirname,'../node_modules/.cache/mongodb-memory-server')}});
 t.after(async()=>{await mongoose.disconnect();await mongo.stop()});await mongoose.connect(mongo.getUri('voucher_test'));
 const Order=require('../models/Order'),Driver=require('../models/Driver'),Wallet=require('../models/WalletTransaction'),Voucher=require('../models/Voucher'),User=require('../models/User'),Config=require('../models/Config');
 const {validateVoucher,attachVoucher,authoritativeVoucherPrice,discountFor}=require('../utils/vouchers');const {settleVoucherCredit}=require('../utils/voucherCredits');const {orderSettlement}=await import('../../shared/orderSettlement.mjs');
 await Promise.all([Voucher.init(),Wallet.init()]);
 const user=await User.create({name:'Customer',phone:'0900000101',password:'fixture',role:'CUSTOMER'}),driver=await Driver.create({name:'Driver',phone:'0900000102',password:'fixture'});
 const spec={code:'ship10',title:'Ship thử',kind:'FIXED',value:10000,maxDiscount:0,minShipping:0,services:['GIAO_HANG','DAT_XE','MUA_HO','DIEU_PHOI','DON_GHEP','ALOFOOD'],tiers:['BRONZE'],startsAt:new Date(Date.now()-1000),endsAt:new Date(Date.now()+86400000),active:true};
 await Voucher.create(validateVoucher(spec));
 let voucherSequence=0;
 const freshCode=async()=>{const code=`SHIPSINGLE${++voucherSequence}`;await Voucher.create(validateVoucher({...spec,code}));return code};
 await t.test('validation, expiry, eligibility and cap',async()=>{
  for(const invalid of [{...spec,kind:'BAD'},{...spec,value:-1},{...spec,kind:'PERCENT',value:101},{...spec,tiers:[]},{...spec,endsAt:spec.startsAt}])assert.throws(()=>validateVoucher(invalid));
  assert.equal(discountFor({kind:'PERCENT',value:50,maxDiscount:8000},30000),8000);assert.equal(discountFor({kind:'FIXED',value:50000},20000),20000);
  await assert.rejects(attachVoucher({serviceType:'GIAO_HANG'},'MISSING',user));await assert.rejects(attachVoucher({serviceType:'GIAO_HANG'},'SHIP10',{membershipPoints:1000}));
 });
 await t.test('server tariff overrides forged base fee without changing COD',async()=>{
  await Config.create({key:'PRICING_CONFIG',value:{tiers:[{maxKm:10,price:20000,type:'fixed'}]}});
  const payload=await authoritativeVoucherPrice({serviceType:'GIAO_HANG',pickupCoordinates:{lat:10,lng:105},deliveryCoordinates:{lat:10.01,lng:105.01},deliveryFee:999999,codAmount:350000,extraSurcharge:7000});
  assert.equal(payload.deliveryFee,20000);assert.equal(payload.codAmount,350000);assert.equal(payload.extraSurcharge,7000);
 });
 for(const feePaidBy of ['SENDER','RECEIVER'])await t.test(`${feePaidBy}: correct cash, gross income and exactly-once wallet credit`,async()=>{
  const order=new Order({customerName:'Customer',customerPhone:user.phone,customerId:user._id,assignedTo:driver._id,status:'DELIVERING',serviceType:'GIAO_HANG',deliveryFee:30000,codAmount:350000,feePaidBy});await attachVoucher(order,await freshCode(),user);await order.save();
  const cash=orderSettlement(order);assert.equal(cash.shippingFee,20000);assert.equal(cash.grossShippingFee,30000);assert.equal(cash.goodsAmount,350000);assert.equal(cash.customerAmount,feePaidBy==='SENDER'?350000:370000);assert.equal(cash.shopAmount,feePaidBy==='SENDER'?330000:350000);
  const before=(await Driver.findById(driver._id)).walletBalance||0;
  await Order.findOneAndUpdate({_id:order._id,status:'DELIVERING'},{$set:{status:'COMPLETED'}},{new:true});await Promise.all(Array.from({length:6},()=>settleVoucherCredit(order._id)));
  assert.equal((await Driver.findById(driver._id)).walletBalance,before+10000);assert.equal(await Wallet.countDocuments({orderId:order._id}),1);
  assert.equal(cash.customerAmount-cash.shopAmount+10000,30000);assert.equal((await Order.findById(order._id)).deliveryFee,30000);
  await assert.rejects(Order.findByIdAndUpdate(order._id,{$set:{deliveryFee:5000}}),/không được sửa/);
 });
 await t.test('batch allocates one discount across stops and never discounts goods',async()=>{
  const order=new Order({customerName:'Customer',customerPhone:user.phone,customerId:user._id,serviceType:'DON_GHEP',status:'PENDING',batchedDeliveries:[{fee:6000,codAmount:50000,feePaidBy:'SENDER'},{fee:14000,codAmount:70000,feePaidBy:'RECEIVER'}]});await attachVoucher(order,await freshCode(),user);await order.save();const cash=orderSettlement(order);assert.equal(cash.shippingDiscount,10000);assert.equal(cash.goodsAmount,120000);assert.equal(cash.stops[0].shippingDiscount,6000);assert.equal(cash.stops[1].shippingDiscount,4000);
  order.batchedDeliveries[1].fee=1000;await order.save();assert.equal(order.voucher.discount,7000);order.status='CANCELLED';await order.save();assert.equal(await Wallet.countDocuments({orderId:order._id}),0);
 });
 await t.test('all service types and admin-priced dispatch preserve principal',async()=>{
  for(const serviceType of spec.services.filter(s=>s!=='DON_GHEP')){const o=new Order({customerName:'Test',customerPhone:user.phone,serviceType,deliveryFee:20000,codAmount:100000,alofoodDetails:{foodTotal:100000},financialDetails:{transactionAmount:5000000}});await attachVoucher(o,await freshCode(),user);await o.save();assert.equal(o.voucher.discount,10000);assert.equal(o.codAmount,100000);assert.equal(o.financialDetails.transactionAmount,5000000)}
  const o=new Order({customerName:'Test',customerPhone:user.phone,serviceType:'DIEU_PHOI',deliveryFee:0});await attachVoucher(o,await freshCode(),user);await o.save();assert.equal(o.voucher.discount,0);o.deliveryFee=15000;await o.save();assert.equal(o.voucher.discount,10000);
 });
 await t.test('ledger failure after atomic credit recovers without double payment',async()=>{
  const o=new Order({customerName:'Test',customerPhone:user.phone,assignedTo:driver._id,status:'DELIVERING',serviceType:'GIAO_HANG',deliveryFee:20000});await attachVoucher(o,await freshCode(),user);await o.save();const before=(await Driver.findById(driver._id)).walletBalance;const original=Wallet.updateOne;Wallet.updateOne=()=>Promise.reject(new Error('temporary ledger outage'));
  try{await Order.findByIdAndUpdate(o._id,{$set:{status:'COMPLETED'}},{new:true})}finally{Wallet.updateOne=original}
  await settleVoucherCredit(o._id);assert.equal((await Driver.findById(driver._id)).walletBalance,before+10000);assert.equal(await Wallet.countDocuments({orderId:o._id}),1);
 });
 await t.test('real authorized HTTP creation and completion retain commission and subsidy',async()=>{
  process.env.JWT_SECRET='isolated-voucher-http';const express=require('express'),jwt=require('jsonwebtoken');
  const app=express();app.use(express.json());app.use('/api/orders',require('../routes/orderRoutes'));app.use('/api/vouchers',require('../routes/voucherRoutes'));app.use('/api/auth',require('../routes/authRoutes'));
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  try{
   await User.updateOne({_id:user._id},{$set:{verificationStatus:'VERIFIED'}});
   const call=async(url,body,role='CUSTOMER',method='POST')=>{const res=await fetch(`http://127.0.0.1:${server.address().port}`+url,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt.sign({id:String(role==='driver'?driver._id:user._id),role,tokenVersion:0},process.env.JWT_SECRET)},body:JSON.stringify(body)});return {status:res.status,...await res.json()}};
   assert.equal((await call('/api/vouchers/admin',spec)).status,403);
   const payload={serviceType:'GIAO_HANG',pickupAddress:'Test',deliveryAddress:'Test2',pickupCoordinates:{lat:10,lng:105},deliveryCoordinates:{lat:10.01,lng:105.01},deliveryFee:999999,codAmount:350000,feePaidBy:'RECEIVER',voucherCode:'SHIP10'};
   const created=await call('/api/orders/customer',payload);assert.equal(created.status,201,JSON.stringify(created));assert.equal(created.data.deliveryFee,20000);assert.equal(created.data.voucher.discount,10000);
   await Order.findByIdAndUpdate(created.data._id,{$set:{status:'PICKED_UP',assignedTo:driver._id,pickedUpAt:new Date(),commissionRate:15}});
   const before=await Driver.findById(driver._id);const completed=await call(`/api/orders/${created.data._id}/complete`,{},'driver');assert.equal(completed.status,200,JSON.stringify(completed));
   const after=await Driver.findById(driver._id);assert.equal(after.walletDebt-before.walletDebt,3000);assert.equal(after.walletBalance-before.walletBalance,10000);assert.equal((await Order.findById(created.data._id)).codAmount,350000);
   await call('/api/auth/fcm-token',{token:'test-device'});assert(await require('../models/PushDevice').exists({token:'test-device',userId:user._id}));assert.equal((await call('/api/auth/fcm-token',{token:'test-device'},'CUSTOMER','DELETE')).status,200);assert.equal(await require('../models/PushDevice').countDocuments({token:'test-device'}),0);
  }finally{await new Promise(r=>server.close(r))}
 });
});
