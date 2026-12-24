import { useEffect, useState } from 'react';
import { getRainReport, getRainReportsToday, getOrderRainReports, getRainPhoto, approveRainReport } from '../services/api';

function ReportPhotos({ report }) {
  const [photos, setPhotos] = useState([]);
  const [expired, setExpired] = useState(report.expired);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(null);
  const [approval, setApproval] = useState(report.approval);
  const [amount, setAmount] = useState(report.approval?.amount || 5000);
  const [approving, setApproving] = useState(false);
  const [approvalError, setApprovalError] = useState('');
  const approve = async () => {
    if (approving) return;
    setApproving(true); setApprovalError('');
    try {
      const result = await approveRainReport(report.reportId || report._id, Number(amount));
      setApproval(result.data.approval);
      window.dispatchEvent(new CustomEvent('rain_approval_changed'));
    } catch (error) { setApprovalError(error.response?.data?.message || 'Không duyệt được. Thử lại cùng mức phí để tiếp tục.'); }
    finally { setApproving(false); }
  };
  useEffect(() => {
    let cancelled = false;
    const urls = [];
    let timer;
    const expire = () => { urls.forEach(URL.revokeObjectURL); setPhotos([]); setSelected(null); setExpired(true); };
    setLoading(true); setError(''); setPhotos([]); setSelected(null);
    const load = async () => {
      try {
        if (report.expired || Date.now() >= new Date(report.expiresAt).getTime()) { expire(); return; }
        const images = [];
        for (const photo of report.photos || []) {
          const blob = await getRainPhoto(report.reportId || report._id, photo.id);
          if (cancelled) return;
          const url = URL.createObjectURL(blob); urls.push(url);
          images.push({ id: photo.id, url });
        }
        if (cancelled) return;
        if (Date.now() >= new Date(report.expiresAt).getTime()) { expire(); return; }
        setPhotos(images);
        timer = setTimeout(expire, Math.max(0, new Date(report.expiresAt).getTime() - Date.now()));
      } catch (failure) {
        if (cancelled) return;
        if (failure.response?.status === 410) expire();
        else setError('Không tải được ảnh báo mưa.');
      } finally { if (!cancelled) setLoading(false); }
    };
    load();
    return () => { cancelled = true; clearTimeout(timer); urls.forEach(URL.revokeObjectURL); };
  }, [report, retry]);
  return <article className="rounded-xl border border-blue-200 bg-white p-3 space-y-2 text-sm text-slate-700">
    <p className="font-bold">{report.driverName} · {report.driverCode}</p>
    <p>{new Date(report.uploadedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} · {report.count} ảnh</p>
    <p>Đơn: {(report.orderCodes || []).join(', ')}</p>
    {expired ? <p>Ảnh đã hết hạn lưu trong ngày và được hệ thống tự động dọn xóa.</p> : loading ? <p role="status">Đang tải ảnh báo mưa…</p> : error ? <p role="alert">{error} <button className="underline" onClick={() => setRetry(x => x + 1)}>Thử lại</button></p> : <>
      <div className="grid grid-cols-2 gap-2">{photos.map((photo, index) => <button key={photo.id} onClick={() => setSelected(selected === photo.id ? null : photo.id)} aria-label={`Phóng to ảnh báo mưa ${index + 1}`}><img src={photo.url} alt={`Ảnh báo mưa ${index + 1}`} className="w-full h-36 object-cover rounded-lg" /></button>)}</div>
      {selected && <img src={photos.find(photo => photo.id === selected)?.url} alt="Ảnh báo mưa phóng to" className="w-full rounded-lg" />}
      <p className="text-xs">Tự xóa lúc {new Date(report.expiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} (giờ Việt Nam).</p>
    </>}
    {approval?.status === 'APPROVED' ? <p className="rounded-lg bg-emerald-50 text-emerald-800 p-3">Đã duyệt +{Number(approval.amount).toLocaleString('vi-VN')}đ/đơn cho riêng tài xế này · {approval.appliedOrders?.length || 0} đơn được cộng{approval.skippedOrders?.length ? ` · ${approval.skippedOrders.length} đơn bỏ qua (đã có phí mưa, đã kết thúc hoặc đổi tài xế)` : ''}.</p> : (!expired || approval?.status === 'PROCESSING') && <div className="space-y-2 border-t border-blue-100 pt-3">
      <label className="block font-semibold">Phí mưa mỗi đơn của {report.driverName}<input type="number" aria-label={`Phí mưa ${report.driverCode}`} min="1" max="1000000" step="1000" value={amount} disabled={approving || !!approval?.approvedAt} onChange={event => setAmount(event.target.value)} className="mt-1 w-full border rounded-lg p-2" /></label>
      <p className="text-xs text-slate-500">Chỉ các đơn trên còn thuộc tài xế này. Không cộng cho tài xế khác hoặc đơn nhận sau báo mưa.</p>
      {approvalError && <p role="alert" className="text-red-700">{approvalError}</p>}
      <button onClick={approve} disabled={approving || loading || !!error || !Number.isSafeInteger(Number(amount)) || Number(amount) <= 0 || Number(amount) > 1000000} className="w-full rounded-xl bg-blue-600 text-white font-bold px-3 py-3 disabled:opacity-50">{approving ? 'Đang duyệt…' : `Duyệt mưa riêng ${report.driverName} (+${Number(amount || 0).toLocaleString('vi-VN')}đ/đơn)`}</button>
    </div>}
  </article>;
}

export default function RainEvidence({ orderId, reportId }) {
  const [reports, setReports] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setReports([]); setError('');
    const request = orderId ? getOrderRainReports(orderId) : reportId ? getRainReport(reportId).then(report => [report]) : getRainReportsToday();
    request.then(data => { if (!cancelled) setReports(data); })
      .catch(() => { if (!cancelled) setError('Không tải được lịch sử báo mưa.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [orderId, reportId, retry]);
  return <section aria-label="Ảnh và lịch sử báo mưa" className="space-y-3">
    {loading ? <p role="status">Đang tải báo mưa…</p> : error ? <p role="alert">{error} <button className="underline" onClick={() => setRetry(x => x + 1)}>Thử lại</button></p> : !reports.length ? <p className="text-sm text-slate-500">{orderId ? 'Đơn chưa có báo mưa.' : 'Chưa có báo mưa trong ngày.'}</p> : reports.map(report => <ReportPhotos key={report._id} report={report} />)}
  </section>;
}
