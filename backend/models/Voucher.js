const mongoose = require('mongoose');
const schema = new mongoose.Schema({
 code: {type:String,required:true,unique:true}, title:{type:String,required:true},
 kind:{type:String,enum:['FIXED','PERCENT'],required:true}, value:{type:Number,required:true,min:1},
 maxDiscount:{type:Number,default:0,min:0}, minShipping:{type:Number,default:0,min:0},
 usageLimit:{type:Number,default:0,min:0}, usedCount:{type:Number,default:0,min:0},
 services:[String], tiers:[String], startsAt:{type:Date,required:true}, endsAt:{type:Date,required:true},
 active:{type:Boolean,default:false}
},{timestamps:true});
module.exports=mongoose.model('Voucher',schema);
