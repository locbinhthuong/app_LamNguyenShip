const mongoose=require('mongoose');
module.exports=mongoose.model('PushDevice',new mongoose.Schema({token:{type:String,unique:true,required:true},userId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},updatedAt:{type:Date,default:Date.now}},{versionKey:false}));
