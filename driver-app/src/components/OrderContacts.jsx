import { Phone, MapPin } from 'lucide-react';

export default function OrderContacts({ order }) {
  return <>
        {/* Liên Hệ */}
        {order.serviceType !== 'DON_GHEP' && (
        <div className="card">
          <p className="text-xs font-bold text-surface-400 uppercase tracking-widest mb-3 flex items-center gap-1">
            <Phone size={14}/> LIÊN HỆ GIAO NHẬN
          </p>
          <div className="flex flex-col gap-3">

            {order.serviceType === 'DAT_XE' ? (
              <div className="flex items-center justify-between mx-[-12px] px-3 pb-2">
                <span className="font-bold text-surface-500 text-[11px] uppercase bg-surface-100 px-3 py-1.5 rounded-lg flex items-center gap-1"><MapPin size={12}/> ĐÓN KHÁCH</span>
                <a href={`tel:${order.senderPhone || order.pickupPhone || order.customerPhone}`} className="bg-surface-100 text-brand-700 font-black tracking-wider px-4 py-2 rounded-xl active:scale-95 transition-transform flex items-center gap-2 border border-surface-200 text-sm"><Phone size={14}/> {order.senderPhone || order.pickupPhone || order.customerPhone}</a>
              </div>
            ) : order.serviceType === 'MUA_HO' ? (
              <div className="flex items-center justify-between mx-[-12px] px-3 pb-2">
                <span className="font-bold text-surface-500 text-[11px] uppercase bg-surface-100 px-3 py-1.5 rounded-lg flex items-center gap-1"><Phone size={12}/> LIÊN HỆ KHÁCH</span>
                <a href={`tel:${order.receiverPhone || order.senderPhone || order.pickupPhone || order.customerPhone}`} className="bg-orange-100 text-orange-700 font-black tracking-wider px-4 py-2 rounded-xl active:scale-95 transition-transform flex items-center gap-2 border border-orange-200 text-sm"><Phone size={14}/> {order.receiverPhone || order.senderPhone || order.pickupPhone || order.customerPhone}</a>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between mx-[-12px] px-3 pb-3 border-b border-surface-100">
                  <span className="font-bold text-surface-500 text-[11px] uppercase bg-surface-100 px-3 py-1.5 rounded-lg flex items-center gap-1"><MapPin size={12}/> ĐIỂM ĐI</span>
                  {(order.senderPhone || order.pickupPhone || (!order.createdBy ? order.customerPhone : null)) ? (
                    <a href={`tel:${order.senderPhone || order.pickupPhone || (!order.createdBy ? order.customerPhone : '')}`} className="bg-orange-100 text-orange-700 font-black tracking-wider px-4 py-2 rounded-xl active:scale-95 transition-transform flex items-center gap-2 border border-orange-200 text-sm"><Phone size={14}/> {order.senderPhone || order.pickupPhone || (!order.createdBy ? order.customerPhone : '')}</a>
                  ) : (
                    <span className="text-xs text-surface-400 italic">Không có SĐT</span>
                  )}
                </div>
                <div className="flex items-center justify-between mx-[-12px] px-3 pt-1 pb-2">
                  <span className="font-bold text-surface-500 text-[11px] uppercase bg-surface-100 px-3 py-1.5 rounded-lg flex items-center gap-1"><MapPin size={12}/> ĐIỂM ĐẾN</span>
                  {(order.receiverPhone || (order.createdBy ? order.customerPhone : null)) ? (
                    <a href={`tel:${order.receiverPhone || (order.createdBy ? order.customerPhone : '')}`} className="bg-surface-100 text-brand-700 font-black tracking-wider px-4 py-2 rounded-xl active:scale-95 transition-transform flex items-center gap-2 border border-surface-200 text-sm"><Phone size={14}/> {order.receiverPhone || (order.createdBy ? order.customerPhone : '')}</a>
                  ) : (
                    <span className="text-xs text-surface-400 italic">Không có SĐT</span>
                  )}
                </div>
              </>
            )}

          </div>
        </div>
        )}

  </>;
}
