const router=require('express').Router();
const {verifyToken,onlyAdmin,onlyCustomer}=require('../middleware/auth');
const Voucher=require('../models/Voucher');
const {validateVoucher,attachVoucher,authoritativeVoucherPrice}=require('../utils/vouchers');
const run=fn=>async(req,res)=>{try{await fn(req,res)}catch(e){res.status(e.code===11000?409:e.status||400).json({success:false,message:e.code===11000?'Mã ưu đãi đã tồn tại.':e.message})}};
router.get('/admin',verifyToken,onlyAdmin,run(async(req,res)=>{
 const rows=await Voucher.find().sort({createdAt:-1}).limit(500).lean();
 const counts=await require('../utils/voucherUsage').countGlobalUsesByCode(rows.map(row=>row.code));
 const data=rows.map(row=>({...row,usedCount:Math.max(Number(row.usedCount||0),counts.get(row.code)||0)}));
 res.json({success:true,data});
}));
router.post('/admin',verifyToken,onlyAdmin,run(async(req,res)=>res.status(201).json({success:true,data:await Voucher.create(validateVoucher(req.body))})));
router.post('/admin/bulk',verifyToken,onlyAdmin,run(async(req,res)=>{
 if(!Array.isArray(req.body.codes)||!req.body.codes.length||req.body.codes.length>50)throw new Error('Nhập từ 1 đến 50 mã mỗi lần.');
 const specs=req.body.codes.map(code=>validateVoucher({...req.body,code}));
 if(new Set(specs.map(s=>s.code)).size!==specs.length)throw new Error('Danh sách có mã trùng lặp.');
 const created=[],skipped=[],failed=[];
 for(const spec of specs){try{created.push(await Voucher.create(spec))}catch(e){if(e.code===11000)skipped.push(spec.code);else failed.push(spec.code)}}
 res.json({success:true,data:{created,skipped,failed}});
}));
router.put('/admin/:id',verifyToken,onlyAdmin,run(async(req,res)=>{
 const payload=validateVoucher(req.body);
 const old=await Voucher.findById(req.params.id);
 if(old&&old.code!==payload.code)throw new Error('Không đổi mã đã tạo. Hãy tạo mã mới để giữ đúng lịch sử sử dụng.');
 const usedCount=old?await require('../utils/voucherUsage').countGlobalUses(old.code):0;
 const data=await Voucher.findByIdAndUpdate(req.params.id,{$set:payload,$max:{usedCount}},{new:true,runValidators:true});
 res.status(data?200:404).json({success:!!data,data,message:data?'Đã lưu':'Không tìm thấy mã'});
}));
router.delete('/admin/:id',verifyToken,onlyAdmin,run(async(req,res)=>{
 const voucher=await Voucher.findById(req.params.id);if(!voucher)return res.status(404).json({success:false,message:'Không tìm thấy mã.'});
 const used=await require('../utils/voucherUsage').unavailableCodesForCode(voucher.code);
 if(used.length)throw Object.assign(new Error(`Mã đã được dùng trong ${used.length} tài khoản. Hãy tắt mã để giữ lịch sử đơn.`),{status:409});
 await Promise.all([require('../models/Announcement').updateMany({voucherCodes:voucher.code},{$pull:{voucherCodes:voucher.code}}),Voucher.deleteOne({_id:voucher._id})]);
 res.json({success:true,message:'Đã xóa voucher và gỡ mã khỏi các bài khuyến mãi.'});
}));
router.get('/mine',verifyToken,onlyCustomer,run(async(req,res)=>{
 const {memberTier}=await import('../../shared/membership.mjs');const points=req.customer.membershipPoints||0,tier=memberTier(points);
 const used=await require('../utils/voucherUsage').unavailableCodes(req.customer._id);
 res.json({success:true,data:{points,tier,vouchers:await Voucher.find({code:{$nin:used},active:true,tiers:tier,startsAt:{$lte:new Date()},endsAt:{$gt:new Date()},$or:[{usageLimit:0},{usageLimit:{$exists:false}},{$expr:{$lt:[{$ifNull:['$usedCount',0]},'$usageLimit']}}]}).sort({endsAt:1})}});
}));
router.post('/quote',verifyToken,onlyCustomer,run(async(req,res)=>{
 let payload={...req.body.order};
 if(payload.serviceType==='ALOFOOD'){
  const shop=await require('../models/User').findById(payload.shopId).lean();if(!shop)throw new Error('Không tìm thấy cửa hàng.');payload.pickupCoordinates=shop.defaultLocation;payload.codAmount=payload.foodTotal;payload.alofoodDetails={foodTotal:payload.foodTotal};
 }
 payload=await authoritativeVoucherPrice(payload);payload.packageDetails=await require('../utils/parcelPricing').quoteParcel(payload.packageDetails||{});
 await attachVoucher(payload,req.body.code,req.customer);const {orderSettlement}=await import('../../shared/orderSettlement.mjs');res.json({success:true,data:{voucher:payload.voucher,settlement:orderSettlement(payload)}});
}));
module.exports=router;
