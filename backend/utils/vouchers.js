const Voucher=require('../models/Voucher');
const SERVICES=['GIAO_HANG','DAT_XE','MUA_HO','DIEU_PHOI','DON_GHEP','ALOFOOD'];
const TIERS=['BRONZE','SILVER','GOLD','VIP'];
function invalid(message,status=400){return Object.assign(new Error(message),{status})}
function money(value,label){const n=Number(value);if(!Number.isSafeInteger(n)||n<0||n>100000000)throw invalid(`${label} không hợp lệ.`);return n}
function validateVoucher(body){
 const code=String(body.code||'').trim().toUpperCase(),title=String(body.title||'').trim();
 if(!/^[A-Z0-9_-]{3,40}$/.test(code)||!title||title.length>120)throw invalid('Nhập mã 3–40 ký tự và tên ưu đãi tối đa 120 ký tự.');
 if(!['FIXED','PERCENT'].includes(body.kind))throw invalid('Loại giảm giá không hợp lệ.');
 const value=money(body.value,'Giá trị giảm'),maxDiscount=money(body.maxDiscount||0,'Giảm tối đa'),minShipping=money(body.minShipping||0,'Phí ship tối thiểu'),usageLimit=money(body.usageLimit??0,'Số lượt sử dụng tối đa');
 if(!value||(body.kind==='PERCENT'&&value>100))throw invalid('Giá trị giảm phải lớn hơn 0; phần trăm tối đa 100.');
 for(const [key,allowed] of [['services',SERVICES],['tiers',TIERS]])if(!Array.isArray(body[key])||!body[key].length||body[key].some(v=>!allowed.includes(v)))throw invalid('Chọn ít nhất một dịch vụ và một hạng thành viên hợp lệ.');
 const startsAt=new Date(body.startsAt),endsAt=new Date(body.endsAt);
 if(!Number.isFinite(+startsAt)||!Number.isFinite(+endsAt)||endsAt<=startsAt)throw invalid('Ngày kết thúc phải sau ngày bắt đầu.');
 return {code,title,kind:body.kind,value,maxDiscount,minShipping,usageLimit,services:[...new Set(body.services)],tiers:[...new Set(body.tiers)],startsAt,endsAt,active:body.active===true};
}
function discountFor(terms,shipping){
 const fee=Math.max(0,Number(shipping)||0);if(!terms||fee<terms.minShipping)return 0;
 const amount=terms.kind==='PERCENT'?Math.floor(fee*terms.value/100):terms.value;
 return Math.min(fee,Math.max(0,amount),terms.maxDiscount>0?terms.maxDiscount:Infinity);
}
async function attachVoucher(order,code,user){
 if(!code)return;
 if(typeof code!=='string'||code.length>40)throw invalid('Mã ưu đãi không hợp lệ.');
 const terms=await Voucher.findOne({code:code.trim().toUpperCase(),active:true}).lean();
 if(!terms||terms.startsAt>new Date()||terms.endsAt<=new Date())throw invalid('Mã ưu đãi không tồn tại, chưa đến hạn hoặc đã hết hạn.');
 if(!user?._id)throw invalid('Vui lòng đăng nhập để dùng mã.',401);
 await require('./voucherUsage').assertAvailable(user._id,terms.code);
 await require('./voucherUsage').assertCapacity(terms.code);
 const {memberTier}=await import('../../shared/membership.mjs');
 if(!terms.services.includes(order.serviceType)||!terms.tiers.includes(memberTier(user.membershipPoints||0)))throw invalid('Mã chưa áp dụng cho dịch vụ hoặc hạng thành viên của bạn.');
 const {orderSettlement}=await import('../../shared/orderSettlement.mjs');
 const shipping=order.serviceType==='DON_GHEP'?(order.batchedDeliveries||[]).reduce((sum,s)=>sum+Number(s.fee||0),0):Number(order.deliveryFee||0);
 // Eligibility uses the full customer shipping charge, including late-night,
 // rain and selected parcel extras. Discount calculation still follows the
 // existing settlement rules and can never exceed the shipping total.
 const eligibleShipping=orderSettlement(order).grossShippingFee;
 if(eligibleShipping>0&&eligibleShipping<terms.minShipping)throw invalid(`Phí ship hiện là ${eligibleShipping.toLocaleString('vi-VN')}đ; mã cần tối thiểu ${terms.minShipping.toLocaleString('vi-VN')}đ.`);
 order.voucher={code:terms.code,title:terms.title,kind:terms.kind,value:terms.value,maxDiscount:terms.maxDiscount,minShipping:terms.minShipping,discount:discountFor(terms,shipping),sponsor:'ALOSHIPP'};
}
// Reuse the server's existing tariff calculation, never accept a client discount or
// client inflated delivery fee to turn a voucher into a wallet subsidy.
async function authoritativeVoucherPrice(payload){
 const result={...payload};
 for(const key of ['codAmount','extraSurcharge','foodTotal'])if(result[key]!=null)money(result[key],key);
 for(const [details,key] of [[result.packageDetails,'bulkyFee'],[result.rideDetails,'surcharge'],[result.financialDetails,'surcharge']])if(details?.[key]!=null)money(details[key],key);
 const estimate=async(input)=>{let output;await require('../controllers/orderController').estimateCustomerFee({body:input},{status(){return this},json(v){output=v}});if(!output?.success)throw invalid('Chưa tính được phí ship. Vui lòng thử lại.',503);return output.data};
 if(result.serviceType==='DIEU_PHOI'){result.deliveryFee=0;result.financialDetails={...result.financialDetails,surcharge:0};return result}
 if(result.serviceType==='DON_GHEP'){
  result.batchedDeliveries=await Promise.all((result.batchedDeliveries||[]).map(async stop=>{const q=await estimate({serviceType:'GIAO_HANG',pickupCoordinates:result.pickupCoordinates,deliveryCoordinates:stop.deliveryCoordinates});if(q.deliveryFee==null)throw invalid('Chọn vị trí bản đồ cho từng điểm trước khi dùng voucher.');return {...stop,fee:q.deliveryFee}}));
  if(!result.batchedDeliveries.length)throw invalid('Đơn ghép cần ít nhất một điểm giao.');
 }else{
  const q=await estimate(result);if(q.deliveryFee==null)throw invalid('Chọn đủ vị trí lấy/giao trên bản đồ trước khi dùng voucher.');
  result.deliveryFee=q.deliveryFee;result.purchaseFeeIncluded=true;
 }
 return result;
}
module.exports={validateVoucher,discountFor,attachVoucher,authoritativeVoucherPrice,SERVICES,TIERS};
