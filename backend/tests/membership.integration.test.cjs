const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),mongoose=require('mongoose'),{MongoMemoryServer}=require('mongodb-memory-server');
test('membership thresholds and durable exactly-once completed-order points',{timeout:120000},async t=>{
 const mongo=await MongoMemoryServer.create({binary:{downloadDir:path.resolve(__dirname,'../node_modules/.cache/mongodb-memory-server')}});t.after(async()=>{await mongoose.disconnect();await mongo.stop()});await mongoose.connect(mongo.getUri('membership_test'));
 const User=require('../models/User'),Order=require('../models/Order'),Reward=require('../models/MembershipReward'),{rewardOrder}=require('../utils/membership'),{memberTier}=await import('../../shared/membership.mjs');
 for(const [points,tier] of [[0,'BRONZE'],[990,'BRONZE'],[1000,'SILVER'],[4990,'SILVER'],[5000,'GOLD'],[10000,'GOLD'],[10010,'VIP']])assert.equal(memberTier(points),tier);
 const u=await User.create({name:'Test',phone:'0900011111',password:'fixture',membershipPoints:990}),shop=await User.create({name:'Shop',phone:'0900011112',password:'fixture',role:'SHOP'});
 const o=await Order.create({customerId:u._id,customerName:'Test',customerPhone:u.phone,serviceType:'ALOFOOD',alofoodDetails:{shopId:shop._id},status:'PENDING'});await rewardOrder(o._id);assert.equal((await User.findById(u._id)).membershipPoints,990);
 o.status='CANCELLED';await o.save();assert.equal((await User.findById(u._id)).membershipPoints,990);
 o.status='COMPLETED';await o.save();await Promise.all(Array.from({length:10},()=>rewardOrder(o._id)));assert.equal((await User.findById(u._id)).membershipPoints,1000);assert.equal((await User.findById(shop._id)).membershipPoints,0);assert.equal(await Reward.countDocuments({_id:o._id}),1);
 const o2=await Order.create({customerId:u._id,customerName:'Test',customerPhone:u.phone,serviceType:'GIAO_HANG',status:'PENDING'});const original=Reward.updateOne;Reward.updateOne=()=>Promise.reject(new Error('ledger unavailable'));try{o2.status='COMPLETED';await o2.save()}finally{Reward.updateOne=original}await rewardOrder(o2._id);assert.equal((await User.findById(u._id)).membershipPoints,1010);assert.equal(await Reward.countDocuments({_id:o2._id}),1);
 await Order.findByIdAndUpdate(o2._id,{$set:{status:'CANCELLED'}},{new:true});assert.equal((await User.findById(u._id)).membershipPoints,1000);
 await Order.findByIdAndUpdate(o2._id,{$set:{status:'COMPLETED'}},{new:true});await rewardOrder(o2._id);assert.equal((await User.findById(u._id)).membershipPoints,1010);
 await Order.findByIdAndUpdate(o2._id,{$set:{customerId:shop._id}},{new:true});assert.equal((await User.findById(u._id)).membershipPoints,1000);assert.equal((await User.findById(shop._id)).membershipPoints,10);
});
