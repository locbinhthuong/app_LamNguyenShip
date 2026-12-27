import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
const money = n => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const signature = payload => JSON.stringify(payload);

// Each service registers its current payload builder, never a DOM submit button.
export function useVoucherForm(voucher, prepare, revision) {
  useLayoutEffect(() => voucher?.register(prepare, signature(revision)));
}
export default function useVoucherBooking() {
  const [code, setCode] = useState(''), [applied, setApplied] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const draft = useRef(null), sequence = useRef(0), submitting = useRef(false);
  const register = useCallback((prepare, revision) => {
    if (draft.current?.revision !== revision) {
      sequence.current++;
      setApplied(null);
    }
    draft.current = { prepare, revision };
  }, []);
  const apply = async () => {
    if (busy || !code.trim() || !draft.current) return;
    const request = ++sequence.current;
    setBusy(true); setApplied(null); setError('');
    try {
      let payload;
      await draft.current.prepare(value => { payload = value; });
      if (!payload) throw new Error('Hoàn tất thông tin đơn hàng trước khi áp dụng mã.');
      const orders = payload.isMultiple ? payload.orders : [payload];
      if (orders.length !== 1) throw new Error('Mỗi mã dùng cho một đơn. Chọn giao chung một đơn hoặc đặt riêng đơn dùng mã.');
      const response = await api.post('/vouchers/quote', { code: code.trim(), order: orders[0] });
      if (!response.data?.success) throw new Error(response.data?.message || 'Không kiểm tra được mã.');
      if (request === sequence.current) setApplied({ code: code.trim().toUpperCase(), signature: signature(payload), quote: response.data.data });
    } catch (e) {
      if (request === sequence.current) setError(e.response?.data?.message || e.message || 'Không kiểm tra được mã.');
    } finally { setBusy(false); }
  };
  const run = async (payload, submit) => {
    if (busy || submitting.current) return;
    if (code.trim() && (!applied || applied.code !== code.trim().toUpperCase() || applied.signature !== signature(payload))) {
      setApplied(null); setError('Vui lòng bấm Áp dụng để xác nhận mã cho thông tin đơn hiện tại.');
      return;
    }
    const next = !applied || !code.trim() ? payload : payload.isMultiple
      ? { ...payload, orders: payload.orders.map(order => ({ ...order, voucherCode: applied.code })) }
      : { ...payload, voucherCode: applied.code };
    submitting.current = true;
    try { await submit(next); } finally { submitting.current = false; }
  };
  const settlement = applied?.quote?.settlement;
  const element = <section className="voucher-entry rounded-xl border border-orange-200 bg-orange-50 p-3 mb-4 text-sm">
    <label className="font-semibold block" htmlFor="shipping-voucher">Mã giảm phí ship</label>
    <input id="shipping-voucher" value={code} maxLength={40} onChange={e => { sequence.current++; setCode(e.target.value.toUpperCase()); setApplied(null); setError(''); }} placeholder="Nhập mã ưu đãi (nếu có)" className="w-full rounded-lg border p-2 mt-2" autoCapitalize="characters" />
    <div className="flex gap-2 items-start mt-2"><p className="text-xs flex-1">Chỉ giảm cước vận chuyển. Tiền hàng, COD và phụ thu giữ nguyên.</p><button type="button" disabled={busy || !code.trim()} onClick={apply} className="shrink-0 rounded-lg bg-orange-700 text-white font-bold px-3 py-2 disabled:opacity-50">{busy ? 'Đang tính…' : 'Áp dụng'}</button></div>
    {busy && <p role="status">Đang kiểm tra…</p>}
    {error && <p role="alert" className="text-red-700 mt-2">{error}</p>}
    {settlement && <div className="mt-3 space-y-2" role="region" aria-label="Voucher đã áp dụng">
      <p><strong>Đã áp dụng {applied.code}</strong></p>
      <p>Phí vận chuyển và phụ thu: {money(settlement.grossShippingFee)}</p>
      <p className="text-green-800">AloShipp giảm: −{money(settlement.shippingDiscount)}</p>
      <p>Phí còn trả: <strong>{money(settlement.shippingFee)}</strong></p>
      <p>{settlement.feePaidBy === 'SENDER' ? 'Shop trả ship' : settlement.feePaidBy === 'MIXED' ? 'Ship theo từng điểm' : 'Khách trả ship'} · Tiền hàng/COD: {money(settlement.goodsAmount)}</p>
      {!settlement.grossShippingFee && <p>Đơn cần báo giá: ưu đãi được tính khi admin chốt phí ship.</p>}
      <p className="text-xs">Bấm nút đặt/tạo đơn của dịch vụ để hoàn tất.</p>
    </div>}
  </section>;
  return { run, register, element, settlement, hasCode: Boolean(code.trim()) };
}
