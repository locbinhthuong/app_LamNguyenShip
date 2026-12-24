import {useEffect,useState} from 'react';
import api from '../services/api';
const services={GIAO_HANG:'Giao hàng',MUA_HO:'Mua hộ',DAT_XE:'Đặt xe',DIEU_PHOI:'Điều phối',DON_GHEP:'Đơn ghép',ALOFOOD:'AloFood'};
const tiers={BRONZE:'Đồng',SILVER:'Bạc',GOLD:'Vàng',VIP:'VIP'};
const empty=()=>({code:'',title:'',kind:'FIXED',value:'',maxDiscount:0,minShipping:0,services:Object.keys(services),tiers:Object.keys(tiers),startsAt:'',endsAt:'',active:false});
const localDate=value=>{if(!value)return '';const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
export default function VoucherSettings(){
 const [rows,setRows]=useState([]),[form,setForm]=useState(empty),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const load=()=>api.get('/api/vouchers/admin').then(r=>setRows(r.data.data));
 useEffect(()=>{load().catch(()=>setMessage('Không tải được voucher.'))},[]);
 const edit=(key,value)=>setForm(f=>({...f,[key]:value}));
 const toggle=(key,value)=>edit(key,form[key].includes(value)?form[key].filter(v=>v!==value):[...form[key],value]);
 const save=async e=>{e.preventDefault();setBusy(true);setMessage('');try{const payload={...form,startsAt:new Date(form.startsAt).toISOString(),endsAt:new Date(form.endsAt).toISOString()};if(form._id)await api.put('/api/vouchers/admin/'+form._id,payload);else await api.post('/api/vouchers/admin',payload);await load();setForm(empty());setMessage('Đã lưu voucher. Đơn đã áp mã giữ điều kiện tại thời điểm đặt.')}catch(e){setMessage(e.response?.data?.message||'Không lưu được voucher. Kiểm tra ngày và giá trị.')}finally{setBusy(false)}};
 return <section className="bg-white border rounded-xl p-5 space-y-4" aria-label="Quản lý voucher">
  <h2 className="text-lg font-bold">Voucher phí ship & hạng thành viên</h2>
  <p className="text-sm text-slate-600">AloShipp bù tiền giảm vào ví tài xế khi hoàn thành. Không giảm COD, tiền hàng hoặc phụ thu. Chỉ kích hoạt sau khi app tài xế đã hỗ trợ hiển thị số tiền thu sau voucher.</p>
  <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th>Mã</th><th>Ưu đãi</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{rows.map(r=><tr key={r._id}><td className="p-2">{r.code}</td><td>{r.kind==='PERCENT'?r.value+'%':Number(r.value).toLocaleString('vi-VN')+'đ'}</td><td>{r.active?'Bật':'Tắt'}</td><td><button type="button" className="underline p-2" onClick={()=>setForm({...r,startsAt:localDate(r.startsAt),endsAt:localDate(r.endsAt)})}>Sửa {r.code}</button></td></tr>)}</tbody></table></div>
  <form onSubmit={save} className="space-y-3">
   <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{[['code','Mã voucher'],['title','Tên ưu đãi']].map(([k,label])=><label key={k} className="text-sm">{label}<input required maxLength={k==='code'?40:120} value={form[k]} onChange={e=>edit(k,e.target.value)} className="border rounded-lg p-2 w-full" /></label>)}
   <label>Loại giảm<select value={form.kind} onChange={e=>edit('kind',e.target.value)} className="border rounded-lg p-2 w-full"><option value="FIXED">Số tiền (đ)</option><option value="PERCENT">Phần trăm (%)</option></select></label>
   {[['value','Giá trị giảm'],['maxDiscount','Giảm tối đa (0 = không giới hạn)'],['minShipping','Cước ship tối thiểu']].map(([k,label])=><label key={k}>{label}<input type="number" min={k==='value'?1:0} max={k==='value'&&form.kind==='PERCENT'?100:100000000} required value={form[k]} onChange={e=>edit(k,e.target.value)} className="border rounded-lg p-2 w-full" /></label>)}
   {[['startsAt','Bắt đầu'],['endsAt','Kết thúc']].map(([k,label])=><label key={k}>{label}<input type="datetime-local" required value={form[k]} onChange={e=>edit(k,e.target.value)} className="border rounded-lg p-2 w-full" /></label>)}</div>
   {[['services','Dịch vụ',services],['tiers','Hạng được dùng',tiers]].map(([key,label,values])=><fieldset key={key}><legend className="font-semibold text-sm">{label}</legend><div className="flex flex-wrap gap-4 mt-2">{Object.entries(values).map(([v,l])=><label key={v} className="flex gap-2"><input type="checkbox" checked={form[key].includes(v)} onChange={()=>toggle(key,v)} />{l}</label>)}</div></fieldset>)}
   <label className="flex gap-2"><input type="checkbox" checked={form.active} onChange={e=>edit('active',e.target.checked)} />Kích hoạt mã</label>
   <div className="flex gap-3"><button disabled={busy} className="bg-blue-600 text-white rounded-lg px-4 py-2">{busy?'Đang lưu…':'Lưu voucher'}</button>{form._id&&<button type="button" onClick={()=>setForm(empty())}>Tạo mã mới</button>}</div>
  </form>{message&&<p role="status" className="text-sm">{message}</p>}
 </section>
}
