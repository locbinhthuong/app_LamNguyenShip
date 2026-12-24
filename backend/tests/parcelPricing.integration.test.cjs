const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const mongoose=require('mongoose'),{MongoMemoryServer}=require('mongodb-memory-server'),express=require('express'),jwt=require('jsonwebtoken');
test('parcel HTTP authorization, admin rates and persisted customer fees',{timeout:120000},async t=>{
 process.env.JWT_SECRET='parcel-isolated';
 const push=require.resolve('../utils/notification');require.cache[push]={id:push,filename:push,loaded:true,exports:{sendNotification:async()=>{},sendMultipleNotifications:async()=>{}}};
 const mongo=await MongoMemoryServer.create({binary:{downloadDir:path.resolve(__dirname,'../node_modules/.cache/mongodb-memory-server')}});let server;
 t.after(async()=>{await new Promise(r=>server?.close(r));await mongoose.disconnect();await mongo.stop()});await mongoose.connect(mongo.getUri('parcel_test'));
 const User=require('../models/User'),Admin=require('../models/Admin');
 const user=await User.create({name:'Test',phone:'0900012345',password:'fixture',role:'CUSTOMER',verificationStatus:'VERIFIED'}),admin=await Admin.create({name:'Admin',phone:'0900012346',password:'fixture'});
 const app=express();app.use(express.json());app.use('/api/orders',require('../routes/orderRoutes'));app.use('/api/config',require('../routes/configRoutes'));
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}`;
 const request=async(url,body,actor=user,method='POST')=>{const res=await fetch(base+url,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt.sign({id:String(actor._id),role:actor===admin?'admin':'CUSTOMER',tokenVersion:0},process.env.JWT_SECRET)},body:JSON.stringify(body)});return {status:res.status,...await res.json()}};
 const config={value:{rules:[{id:'one',label:'Nhỏ',lengthCm:50,widthCm:50,heightCm:50,weightKg:10,fee:15000}]}};
 assert.equal((await request('/api/config/PARCEL_PRICING_CONFIG',config,user,'PUT')).status,403);
 assert.equal((await request('/api/config/PARCEL_PRICING_CONFIG',config,admin,'PUT')).status,200);
 assert.equal((await request('/api/config/PARCEL_PRICING_CONFIG',{value:{rules:[null]}},admin,'PUT')).status,400);
 for(const kind of ['CAKE','FLOWERS','BULKY']){
 const response=await request('/api/orders/customer',{serviceType:'GIAO_HANG',pickupAddress:'Test',deliveryAddress:'Test 2',deliveryFee:20000,codAmount:100000,feePaidBy:'SENDER',packageDetails:{kind,bulkyFee:1,dimensions:{lengthCm:30,widthCm:30,heightCm:30,weightKg:5}}});
 assert.equal(response.status,201,JSON.stringify(response));assert.equal(response.data.packageDetails.bulkyFee,kind==='BULKY'?15000:5000);assert.equal(response.data.codAmount,100000);
 }
 assert.equal((await request('/api/orders/customer',{packageDetails:{kind:['CAKE','FLOWERS']}})).status,400);
});
