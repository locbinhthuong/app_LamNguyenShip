import {useEffect,useState} from 'react';
import {api} from '../services/api';
import {MEMBER_LABELS} from '../../../shared/membership.mjs';
export default function MembershipBenefits(){
 const [data,setData]=useState(null),[error,setError]=useState(''),[copied,setCopied]=useState('');
 useEffect(()=>{let active=true;const load=()=>api.get('/vouchers/mine').then(r=>{if(active){setData(r.data.data);setError('')}}).catch(()=>active&&setError('Chưa tải được điểm và ưu đãi.'));load();for(const e of ['customer_order_notification','customer_socket_connected','focus'])window.addEventListener(e,load);return()=>{active=false;for(const e of ['customer_order_notification','customer_socket_connected','focus'])window.removeEventListener(e,load)}},[]);
 return <section className="m-4 rounded-xl border border-orange-200 bg-orange-50 p-4 space-y-2 text-sm" aria-label="Điểm và ưu đãi thành viên">
  <h2 className="font-bold">Thành viên AloShipp{data?` · Hạng ${MEMBER_LABELS[data.tier]}`:''}</h2>
  {error?<p role="status">{error}</p>:!data?<p>Đang tải điểm…</p>:<>
   <p><strong>{data.points.toLocaleString('vi-VN')} điểm</strong> · Mỗi đơn hoàn thành +10 điểm</p>
   <p className="text-xs text-gray-600">Đồng: dưới 1.000 · Bạc: 1.000–dưới 5.000 · Vàng: 5.000–10.000 · VIP: trên 10.000 điểm.</p>
   <h3 className="font-semibold pt-2">Voucher dành cho bạn</h3>
   {!data.vouchers.length?<p>Chưa có ưu đãi phù hợp với hạng của bạn.</p>:data.vouchers.map(v=><div key={v._id} className="py-3 border-t border-orange-200"><div className="flex items-center justify-between gap-2"><strong>{v.code}</strong><button type="button" className="underline p-2" onClick={async()=>{try{await navigator.clipboard.writeText(v.code);setCopied(v.code)}catch{setCopied('')}}}>{copied===v.code?'Đã sao chép':'Sao chép mã'}</button></div><p>{v.title} · Giảm {v.kind==='PERCENT'?`${v.value}%`:`${v.value.toLocaleString('vi-VN')}đ`} phí ship</p><p className="text-xs">Hết hạn {new Date(v.endsAt).toLocaleString('vi-VN')}. Áp dụng theo dịch vụ của mã; không giảm tiền hàng/COD.</p></div>)}
  </>}
 </section>
}
