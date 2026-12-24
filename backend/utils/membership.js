async function rewardOrder(orderId){
 const Order=require('../models/Order'),User=require('../models/User'),Reward=require('../models/MembershipReward');
 const order=await Order.findById(orderId).lean();if(!order)return;
 const key=String(order._id);
 const eligible=order.status==='COMPLETED'&&order.customerId;
 // A cancelled/reopened order no longer contributes points. Re-completion
 // restores the same 10 points instead of letting repeated status changes farm points.
 await User.updateMany({membershipOrderIds:key,...(eligible?{_id:{$ne:order.customerId}}:{})},{$inc:{membershipPoints:-10},$pull:{membershipOrderIds:key}});
 if(eligible){
  await User.updateOne({_id:order.customerId,membershipOrderIds:{$ne:key}},{$inc:{membershipPoints:10},$addToSet:{membershipOrderIds:key}});
  if(!await User.exists({_id:order.customerId,membershipOrderIds:key}))return;
  try{await Reward.updateOne({_id:order._id},{$set:{userId:order.customerId,points:10,earnedAt:order.deliveredAt||order.updatedAt||new Date()}},{upsert:true})}catch(e){if(e.code!==11000)throw e}
 }else await Reward.updateOne({_id:order._id},{$set:{points:0}});
 const done=await Order.collection.updateOne({_id:order._id,updatedAt:order.updatedAt},{$set:{loyaltySettled:!!eligible,loyaltyPending:false}});
 if(!done.matchedCount)await Order.collection.updateOne({_id:order._id},{$set:{loyaltyPending:true}});
}
function membershipPlugin(schema){
 schema.pre('save',function(){if(this.isModified('status')||this.isModified('customerId'))this.loyaltyPending=true});
 schema.pre('findOneAndUpdate',function(){const u=this.getUpdate()||{},changes={...u,...u.$set,...u.$unset};if('status' in changes||'customerId' in changes)this.setUpdate({...u,$set:{...u.$set,loyaltyPending:true}})});
 const apply=async doc=>{if(!doc?._id)return;try{await rewardOrder(doc._id)}catch(e){console.error('[Membership] Pending:',e.message)}};
 schema.post('save',apply);schema.post('findOneAndUpdate',async function(doc){if(!doc?._id)return;try{await rewardOrder(doc._id)}catch(e){console.error('[Membership] Pending:',e.message)}});
}
function startMembership(){let running=false;const sweep=async()=>{if(running)return;running=true;try{const Order=require('../models/Order');for await(const order of Order.find({$or:[{loyaltyPending:true},{status:'COMPLETED',customerId:{$ne:null},loyaltySettled:{$ne:true}}]}).select('_id').cursor())await rewardOrder(order._id)}catch(e){console.error('[Membership] Pending:',e.message)}finally{running=false}};sweep();const timer=setInterval(sweep,30000);timer.unref();return()=>clearInterval(timer)}
module.exports={rewardOrder,membershipPlugin,startMembership};
