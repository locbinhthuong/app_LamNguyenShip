import { useEffect, useState } from 'react';
import { api } from '../../services/api';
const money=n=>Number(n||0).toLocaleString('vi-VN')+'đ';
export default function useVoucherBooking() {
 const [code,setCode]=useState(''),[pending,setPending]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const changed=e=>{if(!e.target.closest('.voucher-entry'))setPending(null)};document.addEventListener('input',changed);document.addEventListener('change',changed);return()=>{document.removeEventListener('input',changed);document.removeEventListener('change',changed)}},[]);
 const run=async(payload,submit)=>{
  if(!code.trim())return submit(payload);
  if(busy)return;
  setBusy(true);setError('');
  try {
   const orders=payload.isMultiple?payload.orders:[payload];
   if(orders.length>1)throw new Error('ONE_USE_MULTIPLE');
   const quotes=await Promise.all(orders.map(async order=>(await api.post('/vouchers/quote',{code,order})).data.data));
   setPending({payload,quotes,submit,code:code.trim().toUpperCase()});
   setTimeout(()=>document.querySelector('.voucher-entry')?.scrollIntoView({block:'center',behavior:'smooth'}),0);
  }catch(e){setError(e.message==='ONE_USE_MULTIPLE'?'Mỗi mã chỉ dùng cho một đơn. Vui lòng đặt riêng đơn dùng voucher hoặc bỏ mã để tạo nhiều đơn.':e.response?.data?.message||'Không kiểm tra được mã. Vui lòng thử lại.');setTimeout(()=>document.querySelector('.voucher-entry')?.scrollIntoView({block:'center',behavior:'smooth'}),0)}
  finally{setBusy(false)}
 };
 const confirm=async()=>{
  if(busy||!pending)return;setBusy(true);
  try{const p=pending.payload;await pending.submit(p.isMultiple?{...p,orders:p.orders.map(o=>({...o,voucherCode:pending.code}))}:{...p,voucherCode:pending.code});setPending(null);window.dispatchEvent(new Event('vouchers_changed'))}catch(e){setError(e.response?.data?.message||'Không đặt được đơn. Vui lòng thử lại.')}finally{setBusy(false)}
 };
 const element=<section className="voucher-entry rounded-xl border border-orange-200 bg-orange-50 p-3 mb-4 text-sm">
  <label className="font-semibold block" htmlFor="shipping-voucher">Mã giảm phí ship</label>
  <input id="shipping-voucher" value={code} maxLength={40} onChange={e=>{setCode(e.target.value.toUpperCase());setPending(null);setError('')}} placeholder="Nhập mã ưu đãi (nếu có)" className="w-full rounded-lg border p-2 mt-2" autoCapitalize="characters" />
  <div className="flex gap-2 items-start mt-2"><p className="text-xs flex-1">Chỉ giảm cước vận chuyển. Tiền hàng, COD và phụ thu giữ nguyên.</p><button type="button" disabled={busy||!code.trim()} onClick={()=>{const action=document.querySelector('[data-voucher-submit]');if(action&&!action.disabled)action.click();else setError(action?.disabled?'Hoàn tất thông tin đơn và chọn đủ địa chỉ/loại hàng để áp dụng mã.':'Không tìm thấy nút gửi đơn của dịch vụ này.')}} className="shrink-0 rounded-lg bg-orange-700 text-white font-bold px-3 py-2 disabled:opacity-50">{busy?'Đang tính…':'Áp dụng'}</button></div>
  {busy&&<p role="status">Đang kiểm tra…</p>}{error&&<p role="alert" className="text-red-700 mt-2">{error}</p>}
  {pending&&<div className="mt-3 space-y-2" role="region" aria-label="Xác nhận voucher">
   {pending.quotes.map((q,i)=><div key={i}>
    <p><strong>{pending.code}</strong>{pending.quotes.length>1?` · Đơn ${i+1}`:''}</p>
    <p>Phí vận chuyển và phụ thu: {money(q.settlement.grossShippingFee)}</p>
    <p className="text-green-800">AloShipp giảm: −{money(q.settlement.shippingDiscount)}</p>
    <p>Phí còn trả: <strong>{money(q.settlement.shippingFee)}</strong></p>
    <p>{q.settlement.feePaidBy==='SENDER'?'Shop trả ship':'Khách trả ship'} · Tiền hàng/COD: {money(q.settlement.goodsAmount)}</p>
    {!q.settlement.grossShippingFee&&<p>Đơn cần báo giá: ưu đãi được tính khi admin chốt phí ship.</p>}
   </div>)}
   <button type="button" disabled={busy} onClick={confirm} className="bg-red-800 text-orange-50 rounded-lg p-3 w-full font-bold">Xác nhận đặt đơn với voucher</button>
   <button type="button" disabled={busy} onClick={()=>setPending(null)} className="p-2 underline">Quay lại chỉnh đơn</button>
  </div>}
 </section>;
 return {run,element};
}
