const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),mongoose=require('mongoose'),{MongoMemoryServer}=require('mongodb-memory-server');
test('durable customer push audience, retries, expiry and multicast payload',{timeout:120000},async t=>{
 const sent=[];
 const pushModule=require.resolve('../utils/notification');
 const messaging={sendEachForMulticast:async message=>{sent.push(message);return {responses:message.tokens.map(()=>({success:true}))}}};
 require.cache[pushModule]={id:pushModule,filename:pushModule,loaded:true,exports:{admin:{messaging:()=>messaging},sendNotification:async()=>{},sendMultipleNotifications:async()=>{}}};
 const mongo=await MongoMemoryServer.create({binary:{downloadDir:path.resolve(__dirname,'../node_modules/.cache/mongodb-memory-server')}});t.after(async()=>{await mongoose.disconnect();await mongo.stop()});await mongoose.connect(mongo.getUri('push_test'));
 const User=require('../models/User'),Order=require('../models/Order'),Announcement=require('../models/Announcement'),Push=require('../models/CustomerPush'),Device=require('../models/PushDevice'),service=require('../utils/customerPush');
 const users=await User.create([{name:'Buyer',phone:'0900040001',password:'test',fcmToken:'buyer-token'},{name:'Shop',phone:'0900040002',password:'test',role:'SHOP',fcmToken:'shop-token'},{name:'Other',phone:'0900040003',password:'test',fcmToken:'other-token'}]);await Device.create({token:'buyer-second-device',userId:users[0]._id});
 await t.test('order creation and changes only reach purchaser and merchant, no duplicates on replay',async()=>{
  const o=await Order.create({customerName:'Buyer',customerPhone:users[0].phone,customerId:users[0]._id,serviceType:'ALOFOOD',alofoodDetails:{shopId:users[1]._id},status:'WAITING_SHOP'});await service.flushSources();await service.flushSources();assert.equal(await Push.countDocuments(),2);await service.deliverPending();assert.equal(sent.length,2);assert.deepEqual(new Set(sent.flatMap(m=>m.tokens)),new Set(['buyer-token','buyer-second-device','shop-token']));assert(sent.some(m=>m.webpush.fcmOptions.link.includes('/shop/order/')));assert(sent.every(m=>m.webpush.fcmOptions.link.startsWith('https://aloshipp.com/')));assert(sent.every(m=>m.data.eventId===m.android.notification.tag));o.status='ACCEPTED';await o.save();await service.flushSources();await service.deliverPending();assert.equal(sent.length,4);await service.deliverPending();assert.equal(sent.length,4);
 });
 await t.test('news create/edit fanout, inactive and expired items are never sent',async()=>{
  const ann=await Announcement.create({title:'Ưu đãi',content:'Nội dung thử',type:'PROMO',isActive:true});await service.flushSources();assert.equal(await Push.countDocuments({kind:'announcement'}),3);await service.deliverPending();const n=sent.length;
  await Announcement.findByIdAndUpdate(ann._id,{$set:{title:'Ưu đãi sửa'}},{new:true});await service.flushSources();await service.deliverPending();assert.equal(sent.length,n+3);
  const hidden=await Announcement.create({title:'Ẩn',content:'Không gửi',type:'NEWS',isActive:false});const expired=await Announcement.create({title:'Cũ',content:'Không gửi',type:'NEWS',createdAt:new Date(Date.now()-4*86400000)});await service.flushSources();assert.equal(await Push.countDocuments({announcementId:{$in:[String(hidden._id),String(expired._id)]}}),0);
  ann.title='Chờ gửi rồi xóa';await ann.save();await service.flushSources();await Announcement.findByIdAndDelete(ann._id);await service.deliverPending();assert.equal(sent.length,n+3);
 });
 await t.test('transient failure retries; invalid tokens removed; parallel workers claim once',async()=>{
  await service.enqueue({eventId:'retry',kind:'order',title:'Test',body:'Test',url:'/customer/notifications',expiresAt:new Date(Date.now()+60000)},users[0]._id);
  await service.deliverPending(async()=>{throw new Error('fixture network unavailable')});const pending=await Push.findOne({eventId:'retry'});assert.equal(pending.state,'pending');await Push.updateMany({eventId:'retry'},{$set:{nextAttempt:new Date(0)}});let count=0;
  const send=async tokens=>{count++;return tokens.map(token=>token==='buyer-token'?{success:false,error:{code:'messaging/registration-token-not-registered'}}:{success:true})};await Promise.all([service.deliverPending(send),service.deliverPending(send)]);assert.equal(count,1);assert.equal((await User.findById(users[0]._id)).fcmToken,'');assert.equal((await Push.findOne({eventId:'retry'})).state,'sent');
 });
});
