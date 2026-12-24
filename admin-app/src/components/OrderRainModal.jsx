import { useEffect, useRef } from 'react';
import RainEvidence from './RainEvidence';

export default function OrderRainModal({ order, onClose }) {
  const panel = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    panel.current?.focus();
    return () => previous?.focus?.();
  }, []);
  const keyDown = event => {
    if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
    if (event.key !== 'Tab') return;
    const buttons = [...panel.current.querySelectorAll('button:not(:disabled), input:not(:disabled)')];
    if (event.shiftKey && [buttons[0], panel.current].includes(document.activeElement)) { event.preventDefault(); buttons.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
  };
  return <div className="fixed inset-0 z-[9999] bg-black/70 flex items-center justify-center p-4">
    <section ref={panel} tabIndex={-1} onKeyDown={keyDown} role="dialog" aria-modal="true" aria-label="Ảnh báo mưa của đơn" className="bg-white p-5 rounded-2xl w-full max-w-2xl max-h-[90dvh] overflow-y-auto">
      <header className="flex justify-between gap-4 mb-4"><h2 className="font-bold">Báo mưa · Đơn {order.orderCode || order._id.slice(-8)}</h2><button onClick={onClose} className="px-3 py-2 rounded bg-slate-100">Đóng</button></header>
      <RainEvidence orderId={order._id} />
    </section>
  </div>;
}
