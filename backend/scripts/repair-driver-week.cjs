// Dry-run by default. Only rank fields; no commission, orders, debt or wallet writes.
const fs = require('node:fs');
const path = require('node:path');
const { MongoClient } = require('mongoose').mongo;
const { getStartOfWeekVN, getCurrentWeekVN, getTierConfig, completedOrdersInRange } = require('../utils/weekHelper');
const FIELDS = ['weeklyPoints', 'driverTier', 'currentWeek', 'lastWeekPoints', 'lastWeekTier', 'commissionRate', 'isCustomCommission', 'updatedAt'];

async function planRepair(db, now = new Date()) {
  const start = getStartOfWeekVN(now), previous = new Date(start.getTime() - 7 * 86400000);
  const week = getCurrentWeekVN(now);
  // Read driver versions before order counts; concurrent profile/order writes invalidate CAS.
  const drivers = await db.collection('drivers').find({ status: { $ne: 'deleted' } }, {
    projection: Object.fromEntries(['name','driverCode',...FIELDS].map(key=>[key,1])), maxTimeMS:20000
  }).toArray();
  const counts = await db.collection('orders').aggregate([
    { $match: completedOrdersInRange(previous, new Date(start.getTime() + 7 * 86400000)) },
    { $group: { _id:'$assignedTo', current:{ $sum:{ $cond:[{ $gte:['$deliveredAt', start] },1,0] } }, previous:{ $sum:{ $cond:[{ $lt:['$deliveredAt', start] },1,0] } } } }
  ], { maxTimeMS:20000 }).toArray();
  const map = new Map(counts.filter(row=>row._id).map(row=>[String(row._id),row]));
  // Recent legacy orders with no completion timestamp must be reviewed, not guessed.
  const unknown = await db.collection('orders').distinct('assignedTo', {
    status:'COMPLETED', deliveredAt:null,
    $or:[{ updatedAt:{ $gte:previous } },{ createdAt:{ $gte:previous } }]
  }, { maxTimeMS:20000 });
  const unknownIds = new Set(unknown.filter(Boolean).map(String));
  const rows = drivers.map(driver=>{
    const count = map.get(String(driver._id)) || {current:0,previous:0};
    const tier = getTierConfig(count.current);
    const set = { weeklyPoints:count.current, driverTier:tier.tier, currentWeek:week, lastWeekPoints:count.previous, lastWeekTier:getTierConfig(count.previous).tier };
    const changed = Object.keys(set).some(key=>driver[key]!==set[key]);
    return { id:driver._id, name:driver.name, code:driver.driverCode, before:Object.fromEntries(FIELDS.filter(key=>driver[key]!==undefined).map(key=>[key,driver[key]])), set, changed, reviewRequired:unknownIds.has(String(driver._id)) };
  });
  return { checkedAt:now.toISOString(), week, start:start.toISOString(), rows };
}

async function applyRepair(db, plan, backupPath) {
  if (getCurrentWeekVN() !== plan.week) throw new Error('WEEK_CHANGED_RERUN');
  fs.mkdirSync(path.dirname(backupPath),{recursive:true});
  // Contains only rank fields, never credentials. Exclusive creation prevents overwrites.
  fs.writeFileSync(backupPath,JSON.stringify(plan,null,2),{flag:'wx',mode:0o600});
  const result={updated:0,unchanged:0,review:[],concurrent:[],backup:backupPath};
  for (const row of plan.rows) {
    if (row.reviewRequired) { result.review.push(String(row.id)); continue; }
    if (!row.changed) { result.unchanged++; continue; }
    if (getCurrentWeekVN() !== plan.week) throw new Error('WEEK_CHANGED_RERUN');
    const filter={_id:row.id,status:{$ne:'deleted'}};
    for (const field of FIELDS) filter[field]=Object.hasOwn(row.before,field) ? row.before[field] : {$exists:false};
    const update=await db.collection('drivers').updateOne(filter,{$set:{...row.set,updatedAt:new Date()}});
    if(update.matchedCount)result.updated++;else result.concurrent.push(String(row.id));
  }
  return result;
}
module.exports={planRepair,applyRepair};
if(require.main===module){
  require('dotenv').config({path:path.resolve(__dirname,'../.env'),quiet:true});
  (async()=>{
    const args=process.argv.slice(2);
    if(args.length>1||args.some(arg=>!['--apply','--snapshot'].includes(arg)))throw new Error('USE_NO_ARGS_APPLY_OR_SNAPSHOT');
    if(!process.env.MONGO_URI)throw new Error('MONGO_URI_MISSING');
    const client=new MongoClient(process.env.MONGO_URI,{serverSelectionTimeoutMS:5000,maxPoolSize:2});
    try{
      await client.connect();const plan=await planRepair(client.db());
      console.log(`Tuần ${plan.week}; từ ${plan.start}; chế độ ${args.includes('--apply')?'SỬA':'CHỈ KIỂM TRA'}`);
      console.table(plan.rows.filter(row=>row.changed||row.reviewRequired).map(row=>({id:String(row.id),code:row.code,name:row.name,points:`${row.before.weeklyPoints??0} -> ${row.set.weeklyPoints}`,tier:`${row.before.driverTier??1} -> ${row.set.driverTier}`,action:row.reviewRequired?'THIẾU NGÀY HOÀN THÀNH - BỎ QUA':'CẬP NHẬT'})));
      if(args.includes('--snapshot')){
        const backup=path.resolve(__dirname,'../backups',`driver-week-before-restart-${Date.now()}-${process.pid}.json`);
        fs.mkdirSync(path.dirname(backup),{recursive:true});
        fs.writeFileSync(backup,JSON.stringify(plan,null,2),{flag:'wx',mode:0o600});
        console.log(`Đã lưu bản đối chiếu trước restart: ${backup}. Không ghi database.`);
      }else if(args.includes('--apply')){
        const backup=path.resolve(__dirname,'../backups',`driver-week-${Date.now()}-${process.pid}.json`);
        console.log(JSON.stringify(await applyRepair(client.db(),plan,backup),null,2));
      }else console.log('Không ghi dữ liệu. Dùng --apply sau khi backend đã chạy mã tính điểm mới.');
    }finally{await client.close();}
  })().catch(error=>{console.error('Repair stopped:',error.name,/^[A-Z_]+$/.test(error.message)?error.message:(error.code||'CHECK_DB_ACCESS'));process.exitCode=1;});
}
