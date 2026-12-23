import { useEffect, useRef, useState } from 'react';
import { getOrderDeliveryPhotos, getOrderDeliveryPhoto } from '../services/api';

export default function DeliveryPhotosModal({ order, onClose }) {
  const [data, setData] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const panel = useRef(null);

  useEffect(() => { panel.current?.focus(); }, [selected, loading]);

  useEffect(() => {
    const previous = document.activeElement;
    panel.current?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer;
    const urls = [];
    setLoading(true);
    setError('');
    setPhotos([]);
    setSelected(null);
    const load = async () => {
      try {
        const info = await getOrderDeliveryPhotos(order._id);
        if (cancelled) return;
        setData(info);
        if (info.expired || info.deletedAt) return;
        const images = [];
        for (const photo of info.photos) {
          const blob = await getOrderDeliveryPhoto(order._id, photo.id);
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          images.push({ id: photo.id, url });
        }
        if (cancelled) return;
        setPhotos(images);
        if (info.expiresAt) timer = setTimeout(() => {
          urls.forEach(url => URL.revokeObjectURL(url));
          setPhotos([]);
          setSelected(null);
          setData(current => ({ ...current, expired: true }));
        }, Math.max(0, new Date(info.expiresAt).getTime() - Date.now()));
      } catch (failure) {
        urls.forEach(url => URL.revokeObjectURL(url));
        if (!cancelled) setError(failure.response?.status === 410 ? 'Ảnh đã hết hạn lưu 3 ngày.' : 'Không tải được ảnh. Vui lòng thử lại.');
      } finally { if (!cancelled) setLoading(false); }
    };
    load();
    return () => { cancelled = true; clearTimeout(timer); urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [order._id, retry]);

  const keyDown = event => {
    if (event.key === 'Escape') { event.stopPropagation(); selected ? setSelected(null) : onClose(); }
    if (event.key !== 'Tab') return;
    const buttons = [...panel.current.querySelectorAll('button:not(:disabled)')];
    if (event.shiftKey && [buttons[0], panel.current].includes(document.activeElement)) { event.preventDefault(); buttons.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
  };

  return <div className="fixed inset-0 z-[9999] bg-slate-900/70 flex items-center justify-center p-4">
    <section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="delivery-photos-title" onKeyDown={keyDown} className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-5">
      <header className="flex items-start justify-between gap-4 mb-4"><div><h2 id="delivery-photos-title" className="text-lg font-bold text-slate-800">Ảnh xác nhận giao hàng</h2><p className="text-sm text-slate-500">Đơn #{order.orderCode || order._id.slice(-8)}</p></div><button onClick={onClose} className="rounded-lg px-3 py-2 bg-slate-200 text-slate-800 font-semibold">Đóng</button></header>
      {loading ? <p role="status">Đang tải ảnh…</p> : error ? <div role="alert"><p className="text-red-700">{error}</p><button className="mt-3 px-3 py-2 rounded-lg bg-slate-200" onClick={() => setRetry(value => value + 1)}>Thử lại</button></div> : data?.expired || data?.deletedAt ? <p className="text-slate-600">Ảnh đã hết hạn lưu 3 ngày và được hệ thống tự động dọn xóa.</p> : !photos.length ? <p className="text-slate-600">Đơn chưa có ảnh xác nhận giao hàng.</p> : <>
        <p className="text-sm text-slate-600 mb-4">Đã gửi {new Date(data.uploadedAt).toLocaleString('vi-VN')} · Tự xóa {new Date(data.expiresAt).toLocaleString('vi-VN')}</p>
        {selected ? <div><button className="mb-3 px-3 py-2 bg-slate-200 rounded-lg" onClick={() => setSelected(null)}>Về danh sách ảnh</button><img className="max-h-[65dvh] w-full object-contain rounded-xl" src={selected.url} alt="Ảnh giao hàng phóng to" /></div> : <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{photos.map((photo, index) => <button key={photo.id} onClick={() => setSelected(photo)} aria-label={`Phóng to ảnh ${index + 1}`} className="rounded-xl overflow-hidden border border-slate-200"><img className="w-full h-60 object-cover" src={photo.url} alt={`Ảnh giao hàng ${index + 1}`} /><span className="block p-2 text-sm font-semibold">Ảnh {index + 1} · Bấm để phóng to</span></button>)}</div>}
      </>}
    </section>
  </div>;
}
