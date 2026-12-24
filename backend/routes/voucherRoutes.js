const router=require('express').Router();
const {verifyToken,onlyAdmin,onlyCustomer}=require('../middleware/auth');
const Voucher=require('../models/Voucher');
const {validateVoucher,attachVoucher,authoritativeVoucherPrice}=require('../utils/vouchers');
const run=fn=>async(req,res)=>{try{await fn(req,res)}catch(e){res.status(e.code===11000?409:e.status||400).json({success:false,message:e.code===11000?'Mã ưu đãi đã tồn tại.':e.message})}};
router.get('/admin',verifyToken,onlyAdmin,run(async(req,res)=>res.json({success:true,data:await Voucher.find().sort({createdAt:-1}).limit(500)})));
router.post('/admin',verifyToken,onlyAdmin,run(async(req,res)=>res.status(201).json({success:true,data:await Voucher.create(validateVoucher(req.body))})));
router.put('/admin/:id',verifyToken,onlyAdmin,run(async(req,res)=>{const data=await Voucher.findByIdAndUpdate(req.params.id,{$set:validateVoucher(req.body)},{new:true,runValidators:true});res.status(data?200:404).json({success:!!data,data,message:data?'Đã lưu':'Không tìm thấy mã'})}));
router.get('/mine',verifyToken,onlyCustomer,run(async(req,res)=>{
 const {memberTier}=await import('../../shared/membership.mjs');const points=req.customer.membershipPoints||0,tier=memberTier(points);
 res.json({success:true,data:{points,tier,vouchers:await Voucher.find({active:true,tiers:tier,startsAt:{$lte:new Date()},endsAt:{$gt:new Date()}}).sort({endsAt:1}).limit(100)}});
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
