import { useState, useEffect, useRef } from 'react';
import { CloudRain, X } from 'lucide-react';
import RainEvidence from './RainEvidence';

export default function RainConfirmModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [reportData, setReportData] = useState(null);
  const panel = useRef(null);
  const close = () => { window.stopAdminAlarm?.(); setIsOpen(false); setReportData(null); };
  useEffect(() => {
    const report = event => { setReportData(event.detail); setIsOpen(true); };
    const manual = () => { setReportData(null); setIsOpen(true); };
    window.addEventListener('show_rain_confirm_modal', report);
    window.addEventListener('open_manual_rain_modal', manual);
    return () => {
      window.removeEventListener('show_rain_confirm_modal', report);
      window.removeEventListener('open_manual_rain_modal', manual);
    };
  }, []);
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement;
    panel.current?.focus();
    return () => previous?.focus?.();
  }, [isOpen]);
  const keyDown = event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
    if (event.key !== 'Tab') return;
    const nodes = [...panel.current.querySelectorAll('button:not(:disabled), input:not(:disabled)')];
    if (event.shiftKey && [nodes[0], panel.current].includes(document.activeElement)) { event.preventDefault(); nodes.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === nodes.at(-1)) { event.preventDefault(); nodes[0]?.focus(); }
  };
  if (!isOpen) return null;
  return <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-4">
    <section ref={panel} tabIndex={-1} onKeyDown={keyDown} role="dialog" aria-modal="true" aria-labelledby="rain-review-title" className="bg-white rounded-3xl w-full max-w-xl max-h-[92dvh] overflow-y-auto shadow-2xl">
      <header className="bg-blue-600 px-5 py-4 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2"><CloudRain size={24} /><h3 id="rain-review-title" className="font-bold">{reportData ? 'TÀI XẾ BÁO TRỜI MƯA!' : 'Báo mưa tài xế trong ngày'}</h3></div>
        <button onClick={close} aria-label="Đóng báo mưa" className="p-2 rounded-full hover:bg-white/20"><X size={20} /></button>
      </header>
      <div className="p-5 space-y-4">
        <p className="text-sm text-slate-600">Duyệt riêng từng tài xế. Phí chỉ cộng vào các đơn còn đang chạy được gắn trong báo mưa của tài xế đó, mỗi đơn một lần.</p>
        <RainEvidence reportId={reportData?.reportId} />
      </div>
    </section>
  </div>;
}
