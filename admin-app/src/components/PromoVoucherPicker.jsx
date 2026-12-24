import { useEffect, useState } from 'react';
import api from '../services/api';

export default function PromoVoucherPicker({ value, onChange }) {
  const [rows, setRows] = useState([]), [error, setError] = useState(''), [query, setQuery] = useState('');
  useEffect(() => {
    let active = true;
    const load = () => api.get('/api/vouchers/admin').then(r => { if(active){ setRows(r.data.data); setError(''); } })
      .catch(() => active && setError('Không tải được mã voucher. Đóng và mở lại bài đăng để thử lại.'));
    load(); window.addEventListener('admin_vouchers_changed', load);
    return () => { active = false; window.removeEventListener('admin_vouchers_changed', load); };
  }, []);
  return <fieldset className="border rounded-xl p-3 space-y-2">
    <legend className="font-bold">Mã giảm phí ship trong bài khuyến mãi ({value.length}/50)</legend>
    <p className="text-sm text-slate-600">Khách thấy mã phù hợp hạng và còn hạn. Mỗi khách dùng mỗi mã một lần; dùng rồi mã tự ẩn. Bài đăng tồn tại 3 ngày, thời hạn mã theo cài đặt voucher.</p>
    <input aria-label="Tìm mã voucher" placeholder="Tìm mã hoặc tên ưu đãi" value={query} onChange={e=>setQuery(e.target.value)} className="border rounded-lg p-2 w-full" />
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="max-h-48 overflow-y-auto space-y-2">
      {rows.filter(v=>(v.code+' '+v.title).toLowerCase().includes(query.toLowerCase())).map(v=><label key={v._id} className="flex items-start gap-2 text-sm p-2 bg-slate-50 rounded">
        <input type="checkbox" checked={value.includes(v.code)} disabled={!value.includes(v.code)&&value.length>=50} onChange={e=>onChange(e.target.checked?[...value,v.code]:value.filter(c=>c!==v.code))} />
        <span><strong>{v.code}</strong> · {v.title} · {v.kind==='PERCENT'?`${v.value}%`:`${Number(v.value).toLocaleString('vi-VN')}đ`}{!v.active?' · Đang tắt':new Date(v.endsAt)<=new Date()?' · Hết hạn':new Date(v.startsAt)>new Date()?' · Chưa bắt đầu':''}</span>
      </label>)}
      {!rows.length&&!error&&<p className="text-sm">Chưa có mã. Đóng bài đăng và tạo mã trong mục “Tạo và quản lý mã giảm phí ship”.</p>}
    </div>
  </fieldset>;
}
