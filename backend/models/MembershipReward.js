const mongoose=require('mongoose');
module.exports=mongoose.model('MembershipReward',new mongoose.Schema({
 _id:{type:mongoose.Schema.Types.ObjectId,required:true},userId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},points:{type:Number,default:10},earnedAt:{type:Date,required:true}
},{versionKey:false}));
