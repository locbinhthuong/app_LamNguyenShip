import { useEffect, useState } from 'react';
import api from '../services/api';
const columns = [['lengthCm', 'Dài tối đa (cm)'], ['widthCm', 'Rộng tối đa (cm)'], ['heightCm', 'Cao tối đa (cm)'], ['weightKg', 'Nặng tối đa (kg)'], ['fee', 'Phụ phí (đ)']];
export default function ParcelPricingSettings() {
  const [rules, setRules] = useState([]), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [message, setMessage] = useState(''), [failed, setFailed] = useState(false);
  useEffect(() => {
    api.get('/api/config/PARCEL_PRICING_CONFIG').then(res => setRules(res.data.data.value.rules)).catch(() => { setFailed(true); setMessage('Không tải được bảng phụ phí. Tải lại trang trước khi chỉnh sửa.'); }).finally(() => setLoading(false));
  }, []);
  const edit = (index, key, value) => setRules(previous => previous.map((rule, i) => i === index ? { ...rule, [key]: value } : rule));
  const save = async () => {
    setSaving(true); setMessage('');
    try { const res = await api.put('/api/config/PARCEL_PRICING_CONFIG', { value: { rules } }); setRules(res.data.data.value.rules); setMessage('Đã lưu bảng phụ phí. Đơn mới sẽ áp dụng mức mới.'); }
    catch (error) { setMessage(error.response?.data?.message || 'Không lưu được bảng phụ phí.'); }
    finally { setSaving(false); }
  };
  return <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4" aria-label="Phụ phí loại hàng">
    <h2 className="text-lg font-bold">Phụ phí loại hàng</h2>
    <p className="text-sm text-slate-600">Mỗi đơn chỉ chọn một loại. Bánh kem hoặc bó hoa: 5.000đ/đơn. Hàng cồng kềnh áp dụng dòng đầu tiên vừa cả kích thước và trọng lượng; đặt mức nhỏ trước mức lớn.</p>
    {loading ? <p>Đang tải…</p> : <>
      {!rules.length && <p className="text-sm text-amber-800">Chưa có mức cồng kềnh. Khách chưa thể đặt tự động loại hàng này cho đến khi có mức phù hợp.</p>}
      {rules.map((rule, i) => <div key={rule.id} className="border border-slate-200 rounded-xl p-3 space-y-3">
        <div className="flex gap-3 items-center"><label className="flex-1 text-xs font-semibold">Tên mức {i + 1}<input aria-label={`Tên mức ${i + 1}`} value={rule.label} onChange={e => edit(i, 'label', e.target.value)} className="block border rounded-lg w-full p-2 mt-1" /></label><button type="button" className="text-red-600 text-sm p-2" onClick={() => setRules(previous => previous.filter((_, index) => i !== index))}>Xóa mức {i + 1}</button></div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">{columns.map(([key, label]) => <label key={key} className="text-xs font-semibold">{label}<input type="number" min={key === 'fee' ? 0 : 0.1} step={key === 'fee' ? 1 : 0.1} value={rule[key]} onChange={e => edit(i, key, e.target.value)} className="block w-full border rounded-lg p-2 mt-1" /></label>)}</div>
      </div>)}
      <div className="flex flex-wrap gap-3"><button type="button" disabled={failed || saving || rules.length >= 40} onClick={() => setRules(previous => [...previous, { id: crypto.randomUUID(), label: '', lengthCm: '', widthCm: '', heightCm: '', weightKg: '', fee: '' }])} className="border rounded-lg p-2 disabled:opacity-50">Thêm mức cồng kềnh</button><button type="button" disabled={failed || saving} onClick={save} className="bg-blue-600 text-white rounded-lg px-4 py-2 disabled:opacity-50">{saving ? 'Đang lưu…' : 'Lưu phụ phí loại hàng'}</button></div>
    </>}
    {message && <p className="text-sm" role="status">{message}</p>}
  </section>;
}
