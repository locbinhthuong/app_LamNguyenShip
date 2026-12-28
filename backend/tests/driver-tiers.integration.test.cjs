// Isolated MongoDB only. Never loads .env, live APIs, notifications or cron jobs.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const mongoose=require('mongoose');
const {MongoMemoryServer}=require('mongodb-memory-server');
const helper=require('../utils/weekHelper');

test('existing tier thresholds remain unchanged',()=>{
 for(const [points,tier,rate]of [[0,1,20],[10,1,20],[11,2,15],[55,2,15],[56,3,10]]){
  assert.equal(helper.getTierConfig(points).tier,tier);assert.equal(helper.getTierConfig(points).commissionRate,rate);
 }
});

test('tier counting remains correct with existing cleanup and separate performance points',{timeout:180000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'aloshipp-tier-tests-'));
 process.env.ORDER_PROOF_DIR=root;
 const notificationPath=require.resolve('../utils/notification');
 require.cache[notificationPath]={id:notificationPath,filename:notificationPath,loaded:true,exports:{sendNotification:async()=>{},sendMultipleNotifications:async()=>{}}};
 let mongo;
 t.after(async()=>{await mongoose.disconnect();if(mongo)await mongo.stop();for(const file of fs.readdirSync(root))fs.unlinkSync(path.join(root,file));fs.rmdirSync(root);});
 mongo=await MongoMemoryServer.create({binary:{downloadDir:path.resolve(__dirname,'../node_modules/.cache/mongodb-memory-server')}});
 const uri=mongo.getUri('driver_tier_tests');assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:/);await mongoose.connect(uri);
 const Driver=require('../models/Driver'),Order=require('../models/Order');
 const {planRepair,applyRepair}=require('../scripts/repair-driver-week.cjs');
 const now=new Date(),start=helper.getStartOfWeekVN(),prior=new Date(start.getTime()-3*86400000);
 let serial=0;
 const makeDriver=extra=>Driver.create({name:'Tier fixture',phone:`09000000${String(++serial).padStart(2,'0')}`,password:'fixture-only',status:'active',currentWeek:helper.getCurrentWeekVN(),weeklyPoints:0,driverTier:1,commissionRate:20,...extra});
 const rawOrder=(driver,date,extra={})=>({_id:new mongoose.Types.ObjectId(),assignedTo:driver._id,status:'COMPLETED',customerName:'Fixture',customerPhone:'0900000099',deliveryFee:20000,createdAt:date,updatedAt:date,deliveredAt:date,...extra});
 const insert=async(driver,number,date,extra={})=>{if(number)await Order.collection.insertMany(Array.from({length:number},()=>rawOrder(driver,date,extra)));};
 const respond=()=>({code:200,status(code){this.code=code;return this},json(body){this.body=body;return this}});

 await t.test('one current completion remains one point after three old photo cleanups',async()=>{
   const driver=await makeDriver();await insert(driver,1,now);await insert(driver,3,prior,{deliveryProof:{photos:[],expiresAt:start,deletedAt:null}});
   await helper.syncDriverWeeklyStats(driver);assert.equal(driver.weeklyPoints,1);
   await require('../utils/deliveryProofCleanup').cleanupDeliveryProofs(now);
   await helper.syncDriverWeeklyStats(driver);assert.equal(driver.weeklyPoints,1);assert.equal(driver.lastWeekPoints,3);
   const old=await Order.findOne({assignedTo:driver._id,deliveredAt:prior}).lean();assert.ok(old.updatedAt.getTime() >= start.getTime());
   // A real admin edit must also never move the old completion into this week.
   await Order.updateOne({_id:old._id},{$set:{note:'Edited this week'}});
   await helper.syncDriverWeeklyStats(driver);assert.equal(driver.weeklyPoints,1);
   const res=respond();await require('../controllers/driverController').getAllDrivers({query:{}},res);
   assert.equal(res.code,200);assert.equal(res.body.data.find(d=>String(d._id)===String(driver._id)).weeklyPoints,1);
   await new Promise(resolve=>setTimeout(resolve,50));
 });
 await t.test('cross-week creation, missing dates, incomplete and next-week orders do not inflate points',async()=>{
   const driver=await makeDriver({currentWeek:'old-week'});
   await insert(driver,1,now,{createdAt:prior});
   await insert(driver,1,prior,{updatedAt:now});
   await insert(driver,1,now,{deliveredAt:null});
   await insert(driver,1,now,{status:'PICKED_UP'});
   await insert(driver,1,new Date(start.getTime()+7*86400000));
   await helper.syncDriverWeeklyStats(driver);assert.equal(driver.weeklyPoints,1);assert.equal(driver.lastWeekPoints,1);
 });
 await t.test('dry-run/apply, locked commission, financial preservation and idempotency',async()=>{
   const driver=await makeDriver({weeklyPoints:14,driverTier:2,commissionRate:7,isCustomCommission:true,walletDebt:4321,walletBalance:9876});
   await insert(driver,1,now);await insert(driver,3,prior,{updatedAt:now});
   const before=await Driver.collection.findOne({_id:driver._id});
   const plan=await planRepair(mongoose.connection.db);const row=plan.rows.find(r=>String(r.id)===String(driver._id));
   assert.equal(row.set.weeklyPoints,1);assert.equal(row.set.driverTier,1);assert.equal(row.set.commissionRate,undefined);
   assert.deepEqual(await Driver.collection.findOne({_id:driver._id}),before);
   const backup=path.join(root,'repair.json');await applyRepair(mongoose.connection.db,{...plan,rows:[row]},backup);
   const saved=await Driver.collection.findOne({_id:driver._id});assert.equal(saved.weeklyPoints,1);assert.equal(saved.commissionRate,7);assert.equal(saved.walletDebt,4321);assert.equal(saved.walletBalance,9876);
   assert.ok(fs.existsSync(backup));const after=await planRepair(mongoose.connection.db);assert.equal(after.rows.find(r=>String(r.id)===String(driver._id)).changed,false);
 });
 await t.test('repair skips ambiguous completion dates and concurrent changes',async()=>{
   const unknown=await makeDriver({weeklyPoints:4});await insert(unknown,1,now,{deliveredAt:null});
   const racing=await makeDriver({weeklyPoints:4});await insert(racing,1,now);
   const plan=await planRepair(mongoose.connection.db);const rows=plan.rows.filter(r=>[String(unknown._id),String(racing._id)].includes(String(r.id)));
   await Driver.updateOne({_id:racing._id},{$set:{weeklyPoints:5}});
   const result=await applyRepair(mongoose.connection.db,{...plan,rows},path.join(root,'skip.json'));
   assert.deepEqual(result.review,[String(unknown._id)]);assert.deepEqual(result.concurrent,[String(racing._id)]);assert.equal(result.updated,0);
 });
 await t.test('performance points never overwrite the independent tier points',async()=>{
   const driver=await makeDriver();await insert(driver,1,now);
   await helper.syncDriverWeeklyStats(driver);await driver.save();
   const Session=require('../models/DriverOnlineSession');
   // A closed 90-minute session entirely within this week, independent of test run time.
   const sessionStart=new Date(start.getTime()+36*3600000),sessionEnd=new Date(start.getTime()+37.5*3600000);
   await Session.create({driverId:driver._id,startTime:sessionStart,endTime:sessionEnd,durationSeconds:5400,durationMinutes:90,date:sessionStart.toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}),weekIdentifier:helper.getCurrentWeekVN()});
   const res=respond();await require('../controllers/orderController').getDashboardStats({query:{}},res);assert.equal(res.code,200);
   const performance=res.body.data.weeklyDriverStats.find(row=>String(row._id._id)===String(driver._id));
   assert.equal(performance.orderPoints,1);assert.equal(performance.timePoints,3);assert.equal(performance.totalPoints,4);
   const after=await Driver.findById(driver._id);assert.equal(after.weeklyPoints,1);assert.equal(after.driverTier,1);
   await helper.syncDriverWeeklyStats(after);assert.equal(after.weeklyPoints,1);
 });
});
