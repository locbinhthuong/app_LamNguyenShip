import { useEffect, useState } from 'react';
import { getRainReport, getRainReportsToday, getOrderRainReports, getRainPhoto } from '../services/api';

function ReportPhotos({ report }) {
  const [photos, setPhotos] = useState([]);
  const [expired, setExpired] = useState(report.expired);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(null);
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
