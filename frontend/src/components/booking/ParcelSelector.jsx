import React, { useEffect } from 'react';
import { api } from '../../services/api';
const options = [['NORMAL', 'Thông thường'], ['CAKE', 'Bánh kem'], ['FLOWERS', 'Bó hoa'], ['BULKY', 'Cồng kềnh']];
const dimensions = [['lengthCm', 'Dài (cm)'], ['widthCm', 'Rộng (cm)'], ['heightCm', 'Cao (cm)'], ['weightKg', 'Nặng (kg)']];
export const initialParcelQuote = { valid: true, loading: false, packageDetails: { kind: 'NORMAL', bulkyFee: 0 } };

export default function ParcelSelector({ value, onChange, quote, onQuote }) {
  const signature = JSON.stringify(value);
  useEffect(() => {
    let active = true, revision = 0;
    const refresh = async () => {
      const current = ++revision;
      if (value.kind === 'NORMAL') { onQuote(initialParcelQuote); return; }
      if (value.kind === 'BULKY' && dimensions.some(([key]) => !(Number(value.dimensions?.[key]) > 0))) {
        onQuote({ valid: false, loading: false, error: 'Nhập đủ kích thước và trọng lượng để xem phụ phí.' }); return;
      }
      onQuote({ valid: false, loading: true });
      try {
        const response = await api.post('/orders/package-quote', { packageDetails: value });
        if (!response.data?.success) throw new Error('quote failed');
        if (active && revision === current) onQuote({ valid: true, loading: false, packageDetails: response.data.data });
      } catch (error) {
        if (active && revision === current) onQuote({ valid: false, loading: false, error: error.response?.data?.message || 'Chưa tải được phụ phí. Vui lòng thử lại.' });
      }
    };
    const timer = setTimeout(refresh, value.kind === 'NORMAL' ? 0 : 250);
    window.addEventListener('parcel_pricing_updated', refresh);
    return () => { active = false; clearTimeout(timer); window.removeEventListener('parcel_pricing_updated', refresh); };
  }, [signature, onQuote]);
  return <fieldset className="parcel-selector rounded-2xl border border-gray-100 bg-white p-4">
    <legend className="px-1 text-sm font-bold">Loại hàng · chỉ chọn một</legend>
    <div className="grid grid-cols-2 gap-2">
      {options.map(([kind, label]) => <label key={kind} className={`flex items-center gap-2 rounded-xl border p-3 text-sm cursor-pointer ${value.kind === kind ? 'border-red-700 bg-orange-50' : 'border-gray-100'}`}>
        <input type="radio" name="parcelKind" value={kind} checked={value.kind === kind} onChange={() => { onQuote({ valid: kind === 'NORMAL', loading: kind !== 'NORMAL', packageDetails: { kind, bulkyFee: 0 } }); onChange({ kind, dimensions: {} }); }} />
        <span>{label}{['CAKE', 'FLOWERS'].includes(kind) && <small className="block text-xs text-orange-700">+5.000đ/đơn</small>}</span>
      </label>)}
    </div>
    {value.kind === 'BULKY' && <div className="grid grid-cols-2 gap-3 mt-3">{dimensions.map(([key, label]) => <label key={key} className="text-xs font-semibold">{label}<input type="number" min="0.1" max="10000" step="0.1" inputMode="decimal" value={value.dimensions?.[key] || ''}
      onChange={event => { onQuote({ valid: false, loading: true }); onChange({ ...value, dimensions: { ...value.dimensions, [key]: event.target.value } }); }} className="input-field w-full mt-1 p-2" /></label>)}</div>}
    <p className={`text-xs mt-3 ${quote.error ? 'text-red-700' : 'text-gray-600'}`} role="status">{quote.loading ? 'Đang tính phụ phí…' : quote.error || (quote.packageDetails?.bulkyFee ? `Phụ phí loại hàng: ${quote.packageDetails.bulkyFee.toLocaleString('vi-VN')}đ${quote.packageDetails.pricingRuleLabel ? ` · ${quote.packageDetails.pricingRuleLabel}` : ''}` : 'Không cộng phụ phí loại hàng.')}</p>
  </fieldset>;
}
