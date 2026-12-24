const Push=require('../models/CustomerPush'),Device=require('../models/PushDevice'),User=require('../models/User');
const DAY=86400000;
async function enqueue(event,userId){
 const key=`${event.eventId}:${userId}`;
 try{await Push.updateOne({_id:key},{$setOnInsert:{...event,userId,purgeAt:new Date(Date.now()+7*DAY)}},{upsert:true})}catch(e){if(e.code!==11000)throw e}
}
async function queueOrder(event){
 for(const userId of event.recipients||[])await enqueue({eventId:String(event._id),kind:'order',title:event.title,body:event.message,orderId:String(event.orderId),status:event.status,orderEventKind:event.kind,url:event.kind==='deleted'?'/customer/notifications':`/customer/order/${event.orderId}`,createdAt:event.createdAt,expiresAt:new Date(Date.now()+DAY)},userId);
}
async function queueAnnouncement(ann){
 if(!ann.isActive||!['NEWS','PROMO','NOTIFICATION'].includes(ann.type))return;
 const expiresAt=['NEWS','PROMO'].includes(ann.type)?new Date(+new Date(ann.createdAt)+3*DAY):new Date(Date.now()+DAY);if(expiresAt<=new Date())return;
 const eventId=`announcement:${ann._id}:${+new Date(ann.updatedAt)}`;
 for await(const user of User.find({isActive:{$ne:false}}).select('_id role').lean().cursor())await enqueue({eventId,kind:'announcement',title:ann.title,body:String(ann.content||'').slice(0,180),announcementId:String(ann._id),url:`/${user.role==='SHOP'?'shop':'customer'}/notifications?announcement=${ann._id}`,expiresAt},user._id);
}
async function sendCustomerPush(tokens,job){
 const {admin}=require('./notification');
 const data={eventId:job.eventId,kind:job.kind,url:job.url,orderId:job.orderId||'',status:job.status||'',orderEventKind:job.orderEventKind||'',announcementId:job.announcementId||'',title:job.title,body:job.body};
 const responses=[];
 for(let i=0;i<tokens.length;i+=500){const r=await admin.messaging().sendEachForMulticast({tokens:tokens.slice(i,i+500),notification:{title:job.title,body:job.body},data,
  android:{priority:'high',ttl:Math.max(0,+job.expiresAt-Date.now()),notification:{channelId:'aloshipp_customer_updates_v1',sound:'default',tag:job.eventId}},
  apns:{headers:{'apns-priority':'10','apns-expiration':String(Math.floor(+job.expiresAt/1000))},payload:{aps:{sound:'default'}}},
  webpush:{headers:{TTL:String(Math.max(0,Math.floor((+job.expiresAt-Date.now())/1000)))},notification:{icon:'https://aloshipp.com/logoALOSHIPP.png',tag:job.eventId,data},fcmOptions:{link:new URL(job.url,'https://aloshipp.com').href}}
 });responses.push(...r.responses)}
 return responses;
}
async function deliverPending(send=sendCustomerPush){
 for(let i=0;i<50;i++){
  const now=new Date(),lease=new Date(Date.now()+120000);
  const job=await Push.findOneAndUpdate({state:'pending',expiresAt:{$gt:now},nextAttempt:{$lte:now},leaseUntil:{$lte:now}},{$set:{leaseUntil:lease},$inc:{attempts:1}},{new:true}).lean();if(!job)break;
  try{
   const user=await User.findById(job.userId).select('fcmToken isActive role').lean();
   const ann=job.announcementId?await require('../models/Announcement').findById(job.announcementId).lean():null;
   if(!user||user.isActive===false||(job.announcementId&&(!ann?.isActive||job.eventId!==`announcement:${ann._id}:${+new Date(ann.updatedAt)}`||!['NEWS','PROMO','NOTIFICATION'].includes(ann.type)||(['NEWS','PROMO'].includes(ann.type)&&+new Date(ann.createdAt)+3*DAY<=Date.now())))) {await Push.updateOne({_id:job._id},{$set:{state:'skipped'}});continue}
   const devices=await Device.find({userId:user._id}).lean();const tokens=[...new Set([...devices.map(d=>d.token),user.fcmToken].filter(Boolean))];
   if(job.kind==='order'&&user.role==='SHOP')job.url=job.url.replace('/customer/','/shop/');
   const responses=tokens.length?await send(tokens,job):[];let retry=false;
   for(let n=0;n<responses.length;n++)if(!responses[n].success){if(['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(responses[n].error?.code)){await Device.deleteOne({token:tokens[n],userId:user._id});await User.updateOne({_id:user._id,fcmToken:tokens[n]},{$set:{fcmToken:''}})}else retry=true}
   if(retry)throw new Error('Một số thiết bị chưa nhận được thông báo.');
   await Push.updateOne({_id:job._id,leaseUntil:lease},{$set:{state:tokens.length?'sent':'no-device'}});
  }catch(e){await Push.updateOne({_id:job._id,leaseUntil:lease},{$set:{leaseUntil:new Date(0),nextAttempt:new Date(Date.now()+Math.min(3600000,10000*2**Math.min(job.attempts,8)))}});console.error('[Customer push] Retry scheduled:',e.code||e.message)}
 }
}
async function flushSources(){
 const Notification=require('../models/CustomerOrderNotification'),Announcement=require('../models/Announcement');
 for await(const e of Notification.find({pushPending:true}).lean().cursor()){await queueOrder(e);await Notification.updateOne({_id:e._id},{$set:{pushPending:false}})}
 for await(const ann of Announcement.find({pushPending:true}).lean().cursor()){await queueAnnouncement(ann);await Announcement.collection.updateOne({_id:ann._id,updatedAt:ann.updatedAt},{$set:{pushPending:false}})}
}
function startCustomerPush(){let running=false;const tick=async()=>{if(running)return;running=true;try{await flushSources();await deliverPending()}catch(e){console.error('[Customer push] Pending:',e.message)}finally{running=false}};tick();const timer=setInterval(tick,5000);timer.unref();return()=>clearInterval(timer)}
module.exports={enqueue,queueOrder,queueAnnouncement,deliverPending,flushSources,startCustomerPush,sendCustomerPush};
