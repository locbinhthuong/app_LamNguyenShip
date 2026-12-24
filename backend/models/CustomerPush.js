const mongoose=require('mongoose');
const schema=new mongoose.Schema({_id:String,userId:{type:mongoose.Schema.Types.ObjectId,ref:'User',index:true},eventId:String,kind:String,title:String,body:String,url:String,orderId:String,orderEventKind:String,status:String,announcementId:String,createdAt:{type:Date,default:Date.now},expiresAt:Date,leaseUntil:{type:Date,default:()=>new Date(0)},nextAttempt:{type:Date,default:()=>new Date(0)},state:{type:String,default:'pending'},attempts:{type:Number,default:0},purgeAt:Date},{versionKey:false});
schema.index({state:1,nextAttempt:1,leaseUntil:1});schema.index({purgeAt:1},{expireAfterSeconds:0});
module.exports=mongoose.model('CustomerPush',schema);
