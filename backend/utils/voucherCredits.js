const mongoose=require('mongoose');
async function settleVoucherCredit(orderId){
 const Order=require('../models/Order'),Driver=require('../models/Driver'),Wallet=require('../models/WalletTransaction');
 const order=await Order.findOne({_id:orderId,status:'COMPLETED','voucher.discount':{$gt:0},voucherCreditSettled:{$ne:true}}).lean();
 if(!order?.assignedTo)return;
 const {orderSettlement}=await import('../../shared/orderSettlement.mjs');const amount=orderSettlement(order).platformSubsidy;
 if(!amount)return;
 const key=String(order._id);
 // The increment and its idempotency key are one atomic write, including on standalone MongoDB.
 await Driver.updateOne({_id:order.assignedTo,voucherCreditOrders:{$ne:key}},{$inc:{walletBalance:amount},$addToSet:{voucherCreditOrders:key}});
 if(!await Driver.exists({_id:order.assignedTo,voucherCreditOrders:key}))throw new Error('Không tìm thấy tài xế để bù voucher.');
 try{await Wallet.updateOne({benefitKey:`voucher:${key}`},{$setOnInsert:{driverId:order.assignedTo,orderId:order._id,benefitKey:`voucher:${key}`,amount,type:'DEPOSIT',status:'SUCCESS',description:`AloShipp bù voucher ${order.voucher.code} đơn ${key.slice(-8)}`}}, {upsert:true})}catch(e){if(e.code!==11000)throw e}
 await Order.collection.updateOne({_id:order._id},{$set:{voucherCreditSettled:true}});
}
function voucherCreditPlugin(schema){
 const keys=['status','assignedTo','deliveryFee','codAmount','feePaidBy','voucher','batchedDeliveries','packageDetails','extraSurcharge','rideDetails','financialDetails','alofoodDetails'];
 const protectedOrder=doc=>doc?.status==='COMPLETED'&&doc.voucher?.discount>0;
 const fail=()=>Object.assign(new Error('Đơn voucher đã hoàn thành không được sửa tiền, tài xế hoặc trạng thái. Hãy đối soát bằng giao dịch điều chỉnh riêng.'),{status:409});
 schema.pre('save',async function(){if(this.isNew)return;const before=await this.constructor.findById(this._id).lean();if(protectedOrder(before)&&keys.some(key=>this.isModified(key)))throw fail();if(before?.voucher?.code&&before.status!=='COMPLETED')this.$where={...this.$where,status:{$ne:'COMPLETED'}}});
 schema.pre('findOneAndUpdate',async function(){const update=this.getUpdate()||{},changed=Object.keys({...update,...update.$set,...update.$unset,...update.$inc});if(!changed.some(k=>keys.includes(k.split('.')[0])))return;const before=await this.model.findOne(this.getFilter()).lean();if(protectedOrder(before))throw fail();if(before?.voucher?.code)this.setQuery({$and:[this.getFilter(),{status:{$ne:'COMPLETED'}}]})});
 const settle=async doc=>{if(doc?._id)try{await settleVoucherCredit(doc._id)}catch(e){console.error('[Voucher] Credit pending retry:',e.message)}};
 schema.post('save',settle);schema.post('findOneAndUpdate',settle);
}
function startVoucherCredits(){let running=false;const sweep=async()=>{if(running)return;running=true;try{const Order=require('../models/Order');for await(const order of Order.find({status:'COMPLETED','voucher.discount':{$gt:0},voucherCreditSettled:{$ne:true}}).select('_id').cursor())await settleVoucherCredit(order._id)}catch(e){console.error('[Voucher] Pending:',e.message)}finally{running=false}};sweep();const timer=setInterval(sweep,30000);timer.unref();return()=>clearInterval(timer)}
module.exports={settleVoucherCredit,voucherCreditPlugin,startVoucherCredits};
