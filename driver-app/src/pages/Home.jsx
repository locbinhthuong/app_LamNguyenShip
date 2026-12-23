import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ConfirmModal from '../components/ConfirmModal';
import DriverProfileModal from '../components/DriverProfileModal';
import WeeklyScheduleModal from '../components/WeeklyScheduleModal';
import DriverOrderMap from '../components/DriverOrderMap';
import { DriverHeader, DriverNav, TetBanner, OfflineCard } from '../components/DriverShell';
import DriverOrderSummary from '../components/DriverOrderSummary';
import { getAvailableOrders, acceptOrder, pickedUpOrder, completeOrder, getMyOrders, updateMyProfile, getFullImageUrl, getDriverRevenue, updateDriverLocationApi, reportRain, getRainConfig } from '../services/api';
import { Package, Bike, Key, Car, Building2, Landmark, Wrench, ShoppingCart, MapPin, Map, CheckCircle2, Gift, Home as HomeIcon, ClipboardList, Wallet, BarChart3, User, Flag, Navigation, Phone, MessageSquare, AlertCircle, RefreshCw, X, ShieldAlert, Inbox, Truck, Moon, Hourglass, CloudRain } from 'lucide-react';
import api from '../services/api';
import { requestFirebaseToken } from '../utils/firebase';
import { Capacitor } from '@capacitor/core';
import { useGps } from '../context/GpsContext';

const STATUS_CONFIG = {
  ACCEPTED: { label: 'Đã nhận', color: 'bg-brand-500', textColor: 'text-brand-400' },
  PICKED_UP: { label: 'Đã lấy hàng', color: 'bg-yellow-500', textColor: 'text-yellow-400' },
  DELIVERING: { label: 'Đang giao', color: 'bg-brand-600', textColor: 'text-brand-600' },
  COMPLETED: { label: 'Hoàn thành', color: 'bg-green-500', textColor: 'text-green-400' },
  CANCELLED: { label: 'Đã hủy', color: 'bg-red-500', textColor: 'text-red-400' }
};

const getServiceBadge = (order) => {
  const baseClass = "bg-surface-100 text-surface-600 px-2 py-0.5 rounded text-[10px] font-bold border border-surface-200 flex items-center gap-1 inline-flex";
  if (order.serviceType === 'DAT_XE') {
    if (order.subServiceType === 'XE_OM') return <span className={baseClass}><Bike size={12}/> CHỞ KHÁCH</span>;
    if (order.subServiceType === 'LAI_HO_XE_MAY') return <span className={baseClass}><Key size={12}/> LÁI HỘ XE MÁY</span>;
    if (order.subServiceType === 'LAI_HO_OTO') return <span className={baseClass}><Car size={12}/> LÁI HỘ ÔTÔ</span>;
    return <span className={baseClass}><Bike size={12}/> ĐẶT XE</span>;
  }
  if (order.serviceType === 'DIEU_PHOI') {
    if (order.subServiceType === 'NAP_TIEN') return <span className={baseClass}><Building2 size={12}/> NẠP TIỀN</span>;
    if (order.subServiceType === 'RUT_TIEN') return <span className={baseClass}><Landmark size={12}/> RÚT TIỀN</span>;
    return <span className={baseClass}><Wrench size={12}/> ĐIỀU PHỐI</span>;
  }
  if (order.serviceType === 'MUA_HO') {
    return <span className={baseClass}><ShoppingCart size={12}/> MUA HỘ</span>;
  }
  if (order.serviceType === 'ALOFOOD') {
    return <span className="bg-amber-100 text-amber-700 px-2 py-0.5 rounded text-[10px] font-bold border border-amber-200 flex items-center gap-1 inline-flex"><ShoppingCart size={12}/> ALOFOOD</span>;
  }
  return <span className={baseClass}><Package size={12}/> GIAO HÀNG</span>;
};

const getOrderSourceBadge = (order) => {
  const isDispatcherOrder = Boolean(order?.createdBy && !order?.customerId);
  if (isDispatcherOrder) {
    return (
      <span className="bg-surface-100 text-brand-700 px-2 py-0.5 rounded text-[10px] font-extrabold border border-surface-200 inline-flex items-center gap-1">
        🎧 ĐƠN ĐIỀU PHỐI
      </span>
    );
  }
  return (
    <span className="bg-surface-100 text-brand-700 px-2 py-0.5 rounded text-[10px] font-extrabold border border-surface-200 inline-flex items-center gap-1">
      📱 KHÁCH ĐẶT APP • Liên hệ xác nhận đơn
    </span>
  );
};

const getFeePaidByBadge = (order) => {
  if (!order || ['DON_GHEP', 'DAT_XE', 'DIEU_PHOI'].includes(order.serviceType)) return null;
  if (order.feePaidBy === 'SENDER') {
    return (
      <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded text-[10px] font-extrabold border border-amber-300 inline-flex items-center gap-1">
        🏪 Shop trả ship
      </span>
    );
  }
  return (
    <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded text-[10px] font-extrabold border border-emerald-200 inline-flex items-center gap-1">
      👤 Khách trả ship
    </span>
  );
};

const getCardDriverReminder = (reminder) => {
  if (!reminder) return '';
  return reminder
    .split('\n')
    .filter(line => !line.toLowerCase().includes('đang mưa'))
    .join('\n')
    .trim();
};

const calcOrderCooldown = (ord) => {
  if (!ord) return 0;
  // Chỉ khi đơn đang ở trạng thái ĐƠN ƯU TIÊN (gán riêng trong pendingAssignTo / isVipAssigning) mới bỏ đếm 10s.
  // Khi đơn đã chuyển thành ĐƠN TREO (pendingAssignTo rỗng) thì bắt buộc đếm 10s đồng đều cho TẤT CẢ tài xế (cả Fulltime & Part-time)!
  if (
    ord.isVipAssigning ||
    (ord.pendingAssignTo && ord.pendingAssignTo.length > 0)
  ) {
    return 0;
  }
  const orderTime = new Date(ord.updatedAt || ord.createdAt).getTime();
  let elapsedMs;
  if (typeof ord.serverTime === 'number' && typeof ord._receivedPerfNow === 'number') {
    const serverElapsedAtReceive = Math.max(0, ord.serverTime - orderTime);
    const localElapsedSinceReceive = Math.max(0, performance.now() - ord._receivedPerfNow);
    elapsedMs = serverElapsedAtReceive + localElapsedSinceReceive;
  } else {
    const currentServerTime = Date.now() + (window.serverTimeOffset || 0);
    elapsedMs = Math.max(0, currentServerTime - orderTime);
  }
  const remainingMs = 10000 - elapsedMs;
  if (remainingMs <= 0) return 0;
  const secs = Math.ceil(remainingMs / 1000);
  return secs > 10 ? 10 : secs;
};

function OrderCard({ order, onAccept, loading, isFulltimeDriver = false }) {
  const navigate = useNavigate();

  const [cooldown, setCooldown] = useState(() => calcOrderCooldown(order, isFulltimeDriver));

  useEffect(() => {
    const initial = calcOrderCooldown(order, isFulltimeDriver);
    setCooldown(initial);
    if (initial <= 0) return;

    const timer = setInterval(() => {
      const next = calcOrderCooldown(order, isFulltimeDriver);
      setCooldown(prev => (prev !== next ? next : prev));
      if (next <= 0) {
        clearInterval(timer);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [order._id, order.updatedAt, order.createdAt, order.serverTime, order._receivedPerfNow, order.autoAssignNearest, order.isVipAssigning, order.pendingAssignTo, isFulltimeDriver]);

  const handleAccept = async () => {
    await onAccept(order._id);
  };

  return (
    <div className="card mb-3" onClick={() => navigate(`/order/${order._id}`)}>
      <div className="flex justify-between items-start mb-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-surface-500 font-bold line-clamp-1">{order.orderCode || order._id?.slice(-8).toUpperCase()}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {getOrderSourceBadge(order)}
            {getServiceBadge(order)}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="text-sm font-bold text-brand-600">
            {order.codAmount?.toLocaleString()}đ COD
          </span>
          {getFeePaidByBadge(order)}
        </div>
      </div>

      {order.scheduledTime && (
        <div className="bg-surface-100 border border-surface-200 rounded-lg p-2.5 mb-3 text-sm text-brand-800 font-bold flex items-center gap-2">
          ⏰ Hẹn giờ: {new Date(order.scheduledTime).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })}
        </div>
      )}

      {getCardDriverReminder(order.driverReminder) && (
        <div className="bg-red-100 border border-red-200 rounded-lg p-2.5 mb-3 text-base text-red-700 font-bold whitespace-pre-wrap">
          ⚠️ {getCardDriverReminder(order.driverReminder)}
        </div>
      )}

      <div className="space-y-2 mb-3">
        <div className="flex items-start gap-2">
          <span className="text-surface-400 mt-1">{order.serviceType === 'DAT_XE' ? <MapPin size={16}/> : <Package size={16}/>}</span>
          <div className="flex-1">
            <p className="text-xs text-surface-500">{order.serviceType === 'DAT_XE' ? 'Điểm đón' : order.serviceType === 'DIEU_PHOI' ? 'Gặp mặt tại' : 'Lấy hàng'}</p>
            <p className="text-sm text-surface-800 font-medium line-clamp-2">{order.pickupAddress}</p>
          </div>
        </div>
        {order.serviceType !== 'DIEU_PHOI' && (
          <div className="flex items-start gap-2">
            <span className="text-surface-400 mt-1"><CheckCircle2 size={16}/></span>
            <div className="flex-1">
              <p className="text-xs text-surface-500">{order.serviceType === 'DAT_XE' ? 'Điểm đến' : 'Giao hàng'}</p>
              <p className="text-sm text-surface-800 font-medium line-clamp-2">{order.deliveryAddress}</p>
            </div>
          </div>
        )}
      </div>

      <div className="mb-3 flex flex-col gap-1 text-sm text-surface-500 sm:flex-row sm:justify-between">
        <span className="truncate">👤 {order.customerName}</span>
        <span className="shrink-0">📞 {order.customerPhone}</span>
      </div>

      {order.items && order.items.length > 0 && (
        <div className="bg-surface-50 border border-surface-200 rounded-lg p-2 mb-3">
          <p className="text-xs font-bold text-surface-500 mb-1">📦 Hàng hóa:</p>
          <ul className="text-sm font-medium text-surface-800 list-disc list-inside space-y-0.5">
            {order.items.map((item, idx) => <li key={idx} className="line-clamp-2">{item}</li>)}
          </ul>
        </div>
      )}

      {order.serviceType === 'ALOFOOD' && order.alofoodDetails?.cartItems?.length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-lg p-2 mb-3">
          <p className="text-xs font-bold text-orange-600 mb-1">🍔 Món ăn ({order.alofoodDetails.cartItems.length} món):</p>
          <ul className="text-sm font-medium text-surface-800 space-y-1">
            {order.alofoodDetails.cartItems.map((item, idx) => (
              <li key={idx} className="flex justify-between items-start border-b border-orange-100 pb-1 last:border-0 last:pb-0">
                <span className="flex-1 pr-2">
                  <span className="font-bold text-orange-700">{item.quantity}x</span> {item.name}
                  {item.note && <span className="block text-xs text-orange-500 font-normal italic">Ghi chú: {item.note}</span>}
                </span>
                <span className="font-bold">{item.price?.toLocaleString()}đ</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 pt-2 border-t border-orange-200 text-sm font-bold text-orange-800 flex justify-between">
            <span>Tiền ứng cho quán:</span>
            <span>{order.alofoodDetails.foodTotal?.toLocaleString()}đ</span>
          </div>
        </div>
      )}

      {order.note && (
        <div className="bg-white border border-surface-200 rounded-lg p-2 mb-3 text-sm text-surface-900 font-bold whitespace-pre-wrap">
          📝 {order.note}
        </div>
      )}

      <div className="flex flex-col items-center gap-1.5 mt-2 border-t border-surface-100 pt-3">
        <span className="text-green-600 font-black text-sm w-full text-center tracking-wide flex flex-col items-center">
          <span>💵 GIÁ CƯỚC: +{((order.deliveryFee || 0) + (order.packageDetails?.bulkyFee || 0) + (order.rideDetails?.surcharge || 0) + (order.extraSurcharge || 0)).toLocaleString()}đ</span>
          {order.serviceType === 'MUA_HO' && <span className="text-[10px] text-emerald-700 font-bold tracking-normal mt-0.5">( đã cộng phí mua hộ: 5.000đ )</span>}
          {order.packageDetails?.bulkyFee > 0 && <span className="text-[10px] text-orange-600 font-bold tracking-normal mt-0.5">( đã cộng phí cồng kềnh: {order.packageDetails.bulkyFee.toLocaleString()}đ )</span>}
          {order.rideDetails?.surcharge > 0 && <span className="text-[10px] text-brand-600 font-bold tracking-normal mt-0.5">( đã cộng phí lái hộ: {order.rideDetails.surcharge.toLocaleString()}đ )</span>}
        </span>
        {order.adminBonus > 0 && (
          <span className="text-surface-600 font-black text-xs w-full text-center tracking-wide flex items-center justify-center gap-1 bg-surface-50 py-1 rounded-md">
            <Gift size={14}/> THƯỞNG HIỆU SUẤT HOÀN THÀNH ĐƠN HÀNG: +{order.adminBonus?.toLocaleString()}đ
          </span>
        )}
        {cooldown > 0 ? (
          <button
            disabled
            onClick={(e) => e.stopPropagation()}
            className="bg-surface-400 text-white font-bold py-3 w-full text-[15px] rounded-xl shadow-sm uppercase tracking-wider"
          >
            ĐỌC ĐƠN HÀNG ({cooldown}s)
          </button>
        ) : (
          <button
            onClick={(e) => { e.stopPropagation(); onAccept(); }}
            disabled={loading}
            className="driver-primary w-full disabled:opacity-50"
          >
            {loading ? 'ĐANG NHẬN ĐƠN...' : 'NHẬN ĐƠN NGAY'}
          </button>
        )}
      </div>
    </div>
  );
}

function ActiveOrderCard({ order, onAction, loading }) {
  const navigate = useNavigate();
  const config = STATUS_CONFIG[order.status] || {};

    const getNextAction = () => {
    switch (order.status) {
      case 'ACCEPTED':
        return { label: order.serviceType === 'DAT_XE' ? 'Đã đón khách' : order.serviceType === 'MUA_HO' ? 'Đã mua hàng' : order.serviceType === 'ALOFOOD' ? 'Đã lấy đồ ăn' : 'Đã lấy hàng', action: 'pickup', color: 'bg-[#aa3900] hover:bg-[#8b2e00] text-white' };
      case 'PICKED_UP':
      case 'DELIVERING':
        return { label: order.serviceType === 'DAT_XE' ? 'Đã trả khách' : 'Hoàn thành', action: 'complete', color: 'bg-[#aa3900] hover:bg-[#8b2e00] text-white' };
      default:
        return null;
    }
  };

  const nextAction = getNextAction();

  return (
    <div className="card mb-3 border-2 border-brand-500 relative overflow-hidden" onClick={() => navigate(`/order/${order._id}`)}>
      <div className="absolute top-0 right-0 bg-brand-500 text-white text-xs font-bold px-3 py-1 rounded-bl-lg">
         {config.label}
      </div>
      <div className="flex justify-between items-start mb-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-surface-500 font-bold line-clamp-1">{order.orderCode || order._id?.slice(-8).toUpperCase()}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {getOrderSourceBadge(order)}
            {getServiceBadge(order)}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 mr-20">
          <span className="text-sm font-bold text-brand-600">
            {order.codAmount?.toLocaleString()}đ COD
          </span>
          {getFeePaidByBadge(order)}
        </div>
      </div>

      {order.scheduledTime && (
        <div className="bg-surface-100 border border-surface-200 rounded-lg p-2.5 mb-3 text-sm text-brand-800 font-bold flex items-center gap-2">
          ⏰ Hẹn giờ: {new Date(order.scheduledTime).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })}
        </div>
      )}

      {getCardDriverReminder(order.driverReminder) && (
        <div className="bg-red-100 border border-red-200 rounded-lg p-2.5 mb-3 text-base text-red-700 font-bold whitespace-pre-wrap">
          ⚠️ {getCardDriverReminder(order.driverReminder)}
        </div>
      )}

      {order.status === 'ACCEPTED' && order.isLatePickup && (
        <div className="bg-amber-50 border-2 border-amber-400 rounded-xl p-2.5 mb-3 text-xs text-amber-900 font-bold flex items-center justify-between gap-2">
          <span>⏰ NHẮC NHỞ LẤY ĐƠN (QUÁ 15 PHÚT): Hãy nhanh chóng tới shop lấy đơn!</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              window.dispatchEvent(new CustomEvent('stop_warning_alarm_event'));
            }}
            className="shrink-0 bg-amber-600 text-white px-2 py-1 rounded-lg text-[10px] font-black uppercase"
          >
            🔕 Tắt
          </button>
        </div>
      )}

      {(order.status === 'PICKED_UP' || order.status === 'DELIVERING') && order.isLateDelivery && (
        <div className="bg-red-50 border-2 border-red-400 rounded-xl p-2.5 mb-3 text-xs text-red-900 font-bold flex items-center justify-between gap-2">
          <span>
            🚨 GIAO TRỄ (&gt;35 PHÚT): {order.lateReason ? `Lý do: ${order.lateReason}` : 'Bấm vào đơn để chọn lý do giao trễ!'}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              window.dispatchEvent(new CustomEvent('stop_warning_alarm_event'));
            }}
            className="shrink-0 bg-red-600 text-white px-2 py-1 rounded-lg text-[10px] font-black uppercase"
          >
            🔕 Tắt
          </button>
        </div>
      )}

      <div className="space-y-2 mb-3">
        <div className="flex items-start gap-2">
          <span className="text-surface-400 mt-1">{order.serviceType === 'DAT_XE' ? <MapPin size={16}/> : <Package size={16}/>}</span>
          <div className="flex-1">
            <p className="text-xs text-surface-500">{order.serviceType === 'DAT_XE' ? 'Điểm đón' : order.serviceType === 'DIEU_PHOI' ? 'Gặp mặt tại' : 'Lấy hàng'}</p>
            <p className="text-sm text-surface-800 font-medium line-clamp-2">{order.pickupAddress}</p>
          </div>
        </div>
        {order.serviceType !== 'DIEU_PHOI' && (
          <div className="flex items-start gap-2">
            <span className="text-surface-400 mt-1"><CheckCircle2 size={16}/></span>
            <div className="flex-1">
              <p className="text-xs text-surface-500">{order.serviceType === 'DAT_XE' ? 'Điểm đến' : 'Giao hàng'}</p>
              <p className="text-sm text-surface-800 font-medium line-clamp-2">{order.deliveryAddress}</p>
            </div>
          </div>
        )}
      </div>

      <div className="mb-3 flex flex-col gap-1 text-sm text-surface-500 sm:flex-row sm:justify-between">
        <span className="truncate">👤 {order.customerName}</span>
        <div className="flex justify-between sm:justify-end items-center gap-3">
          <span className="shrink-0">📞 {order.customerPhone}</span>
          <a href={`tel:${order.customerPhone}`} onClick={(e) => e.stopPropagation()} className="bg-green-100 text-green-700 px-3 py-0.5 rounded-full text-xs font-bold border border-green-200">
            GỌI
          </a>
        </div>
      </div>

      {order.items && order.items.length > 0 && (
        <div className="bg-surface-50 border border-surface-200 rounded-lg p-2 mb-3">
          <p className="text-xs font-bold text-surface-500 mb-1">📦 Hàng hóa:</p>
          <ul className="text-sm font-medium text-surface-800 list-disc list-inside space-y-0.5">
            {order.items.map((item, idx) => <li key={idx} className="line-clamp-2">{item}</li>)}
          </ul>
        </div>
      )}

      {order.serviceType === 'ALOFOOD' && order.alofoodDetails?.cartItems?.length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-lg p-2 mb-3">
          <p className="text-xs font-bold text-orange-600 mb-1">🍔 Món ăn ({order.alofoodDetails.cartItems.length} món):</p>
          <ul className="text-sm font-medium text-surface-800 space-y-1">
            {order.alofoodDetails.cartItems.map((item, idx) => (
              <li key={idx} className="flex justify-between items-start border-b border-orange-100 pb-1 last:border-0 last:pb-0">
                <span className="flex-1 pr-2">
                  <span className="font-bold text-orange-700">{item.quantity}x</span> {item.name}
                  {item.note && <span className="block text-xs text-orange-500 font-normal italic">Ghi chú: {item.note}</span>}
                </span>
                <span className="font-bold">{item.price?.toLocaleString()}đ</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 pt-2 border-t border-orange-200 text-sm font-bold text-orange-800 flex justify-between">
            <span>Tiền ứng cho quán:</span>
            <span>{order.alofoodDetails.foodTotal?.toLocaleString()}đ</span>
          </div>
        </div>
      )}

      {order.note && (
        <div className="bg-white border border-surface-200 rounded-lg p-2 mb-3 text-sm text-surface-900 font-bold whitespace-pre-wrap">
          📝 {order.note}
        </div>
      )}

      <div className="flex flex-col items-center gap-1.5 mt-2 border-t border-surface-100 pt-3">
        <span className="text-green-600 font-black text-sm w-full text-center tracking-wide flex flex-col items-center">
          <span>💵 GIÁ CƯỚC: +{((order.deliveryFee || 0) + (order.packageDetails?.bulkyFee || 0) + (order.rideDetails?.surcharge || 0) + (order.extraSurcharge || 0)).toLocaleString()}đ</span>
          {order.serviceType === 'MUA_HO' && <span className="text-[10px] text-emerald-700 font-bold tracking-normal mt-0.5">( đã cộng phí mua hộ: 5.000đ )</span>}
          {order.packageDetails?.bulkyFee > 0 && <span className="text-[10px] text-orange-600 font-bold tracking-normal mt-0.5">( đã cộng phí cồng kềnh: {order.packageDetails.bulkyFee.toLocaleString()}đ )</span>}
          {order.rideDetails?.surcharge > 0 && <span className="text-[10px] text-brand-600 font-bold tracking-normal mt-0.5">( đã cộng phí lái hộ: {order.rideDetails.surcharge.toLocaleString()}đ )</span>}
        </span>
      </div>
      
      {order.adminBonus > 0 && (
        <div className="mb-2 bg-surface-50 rounded-lg p-2 text-center border border-surface-200 flex items-center justify-center gap-1">
           <Gift size={14} className="text-surface-600"/> <span className="text-surface-700 font-bold text-xs tracking-wide">THƯỞNG HIỆU SUẤT HOÀN THÀNH ĐƠN HÀNG: +{order.adminBonus?.toLocaleString()}đ</span>
        </div>
      )}

      {nextAction && (
        <button
          onClick={(e) => { e.stopPropagation(); onAction(order._id, nextAction.action); }}
          disabled={loading}
          className={`${nextAction.color} mt-2 py-2.5 text-white font-bold w-full rounded-xl uppercase tracking-wider text-sm`}
        >
          {loading ? 'Đang xử lý...' : nextAction.label}
        </button>
      )}
    </div>
  );
}

export default function Home() {
  const { driver, setOnline, logout, loadProfile } = useAuth();
  const { currentCoords } = useGps();
  const navigate = useNavigate();
  const [availableOrders, setAvailableOrders] = useState([]);
  const [myActiveOrders, setMyActiveOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [filter, setFilter] = useState('available');
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'map'
  const [showToast, setShowToast] = useState(null);
  const [logoutModal, setLogoutModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showPendingModal, setShowPendingModal] = useState(false);
  const [editModal, setEditModal] = useState(false);
  const [confirmAcceptOrder, setConfirmAcceptOrder] = useState(null); // ID đơn hàng đang được hỏi Xác Nhận
  const [historyOrders, setHistoryOrders] = useState([]);
  const [isOnlineToggling, setIsOnlineToggling] = useState(false);
  const scrollRef = useRef(null);
  const trackRef = useRef(null);
  const tabTouchRef = useRef({
    startX: null,
    startY: null,
    startTime: 0,
    lastX: 0,
    axis: null,
    activeScrollEl: null
  });
  const TAB_KEYS = ['available', 'active', 'history'];
  const activeTabIndex = Math.max(0, TAB_KEYS.indexOf(filter));

  const switchToTab = useCallback((tabKey) => {
    const idx = Math.max(0, ['available', 'active', 'history'].indexOf(tabKey));
    setFilter(tabKey);
    if (trackRef.current) {
      trackRef.current.style.transition = 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)';
      trackRef.current.style.transform = `translate3d(-${idx * (100 / 3)}%, 0, 0)`;
    }
  }, []);

  const handleTabTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    const target = e.target;
    if (
      target.closest('button') ||
      target.closest('a') ||
      target.closest('input') ||
      target.closest('textarea') ||
      target.closest('select') ||
      target.closest('.no-swipe')
    ) {
      tabTouchRef.current = { startX: null, startY: null, startTime: 0, lastX: 0, axis: 'ignore', activeScrollEl: null };
      return;
    }
    const clientX = e.touches[0].clientX;
    const clientY = e.touches[0].clientY;
    const panelEl = target.closest('.driver-tab-panel');
    tabTouchRef.current = {
      startX: clientX,
      startY: clientY,
      startTime: performance.now(),
      lastX: clientX,
      axis: null,
      activeScrollEl: panelEl
    };
  };

  const handleTabTouchMove = (e) => {
    const st = tabTouchRef.current;
    if (st.startX === null || st.axis === 'ignore' || st.axis === 'y') return;

    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const dx = currentX - st.startX;
    const dy = currentY - st.startY;
    st.lastX = currentX;

    if (st.axis === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        st.axis = 'x';
        if (st.activeScrollEl) {
          st.activeScrollEl.style.overflowY = 'hidden';
        }
        if (trackRef.current) {
          trackRef.current.style.transition = 'none';
        }
      } else {
        st.axis = 'y';
        return;
      }
    }

    if (st.axis === 'x' && trackRef.current) {
      let effectiveDx = dx;
      if ((activeTabIndex === 0 && dx > 0) || (activeTabIndex === 2 && dx < 0)) {
        effectiveDx = dx * 0.25;
      }
      trackRef.current.style.transform = `translate3d(calc(-${activeTabIndex * (100 / 3)}% + ${effectiveDx}px), 0, 0)`;
    }
  };

  const handleTabTouchEnd = () => {
    const st = tabTouchRef.current;
    if (st.activeScrollEl) {
      st.activeScrollEl.style.overflowY = 'auto';
    }
    if (st.startX === null || st.axis !== 'x') {
      tabTouchRef.current = { startX: null, startY: null, startTime: 0, lastX: 0, axis: null, activeScrollEl: null };
      if (trackRef.current) {
        trackRef.current.style.transition = 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)';
        trackRef.current.style.transform = `translate3d(-${activeTabIndex * (100 / 3)}%, 0, 0)`;
      }
      return;
    }

    const dx = st.lastX - st.startX;
    const elapsed = Math.max(1, performance.now() - st.startTime);
    const velocity = dx / elapsed;
    const viewportW = scrollRef.current?.offsetWidth || window.innerWidth || 360;

    let nextIdx = activeTabIndex;
    if ((dx < -viewportW * 0.18 || (dx < -25 && velocity < -0.35)) && activeTabIndex < 2) {
      nextIdx = activeTabIndex + 1;
    } else if ((dx > viewportW * 0.18 || (dx > 25 && velocity > 0.35)) && activeTabIndex > 0) {
      nextIdx = activeTabIndex - 1;
    }

    tabTouchRef.current = { startX: null, startY: null, startTime: 0, lastX: 0, axis: null, activeScrollEl: null };
    switchToTab(TAB_KEYS[nextIdx]);
  };
  const [dailyStats, setDailyStats] = useState({ fee: 0, orders: 0 });
  const [rainConfig, setRainConfig] = useState({ isEnabled: false, amount: 5000 });
  const [reportingRain, setReportingRain] = useState(false);
  const [showRainConfirm, setShowRainConfirm] = useState(false);
  const [rainReportedRecently, setRainReportedRecently] = useState(false);

  // GPS Tracking via Context
  const { 
    gpsStatus, 
    toggleGPS,
    showLocationDisclosure, 
    handleAcceptDisclosure, 
    handleDeclineDisclosure 
  } = useGps();

  // WakeLock and Background Tracking are now handled in GpsContext

  const loadData = useCallback(async (isBackground = false) => {
    try {
      if (!isBackground) setLoading(true);
      const [available, myAllRes] = await Promise.all([
        getAvailableOrders(),
        getMyOrders({ limit: 40 })
      ]);
      setAvailableOrders(Array.isArray(available.data) ? available.data : []);
      
      const allMyOrders = Array.isArray(myAllRes.data) ? myAllRes.data : [];
      let activeArr = allMyOrders.filter(o => ['ACCEPTED', 'PICKED_UP', 'DELIVERING'].includes(o.status));
      
      const statusWeight = { 'DELIVERING': 3, 'PICKED_UP': 2, 'ACCEPTED': 1 };
      
      activeArr.sort((a, b) => {
         const w1 = statusWeight[a.status] || 0;
         const w2 = statusWeight[b.status] || 0;
         if (w1 !== w2) return w2 - w1;
         return new Date(b.updatedAt) - new Date(a.updatedAt);
      });
      setMyActiveOrders(activeArr);
      
      const historyArr = allMyOrders.filter(o => ['COMPLETED', 'CANCELLED'].includes(o.status)).sort((a,b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 15);
      setHistoryOrders(historyArr);

      // Nạp Doanh thu nóng trong ngày & cấu hình phụ phí mưa chạy ngầm (không chặn hiển thị đơn)
      getDriverRevenue().then(revenueRes => {
        if (revenueRes?.success && revenueRes.data) {
          setDailyStats({
            fee: revenueRes.data.dailyFee || 0,
            orders: revenueRes.data.dailyOrders != null 
              ? revenueRes.data.dailyOrders 
              : (revenueRes.data.todayOrders != null ? revenueRes.data.todayOrders : 0)
          });
        }
      }).catch(() => {});

      getRainConfig().then(res => {
        if (res?.success && res.data?.value) {
          setRainConfig(res.data.value);
        }
      }).catch(() => {});

    } catch (error) {
      console.error('Lỗi lấy dữ liệu trang chủ:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Xin quyền Push Notification mồi (Dùng cho Notification Native lúc Màn hình chạy ngầm)
    if (Capacitor.isNativePlatform()) {
      import('@capacitor/local-notifications').then(({ LocalNotifications }) => {
        LocalNotifications.requestPermissions();
      }).catch(console.error);
    }
  }, []);

  const showNotification = (message, type = 'success') => {
    setShowToast({ message, type });
    setTimeout(() => setShowToast(null), 3000);
  };



  useEffect(() => {
    const loadBackground = () => loadData(true);
    const loadForeground = () => loadData(false);
    const handleFocusAvailable = () => {
      switchToTab('available');
      loadData(true);
    };

    loadData(false);
    window.addEventListener('refresh_data', loadForeground);
    window.addEventListener('focus_available_orders', handleFocusAvailable);
    // Giảm tần suất Polling xuống 30s vì đã có Socket Realtime
    const interval = setInterval(() => loadData(true), 30000);

    const handleNewOrder = (e) => {
       if (!driver?.isOnline) return; // BỎ QUA NẾU ĐANG OFFLINE
       
       const newOrder = e.detail;
       if (!newOrder || !newOrder._id) return;

       if (newOrder.isDummy) {
           loadData(true);
           return;
       }

       // Lọc bỏ nếu đơn hàng đang được gán độc quyền cho tài xế/nhóm tài xế khác
       if (newOrder.pendingAssignTo && newOrder.pendingAssignTo.length > 0) {
           const isDriverInGroup = newOrder.pendingAssignTo.some(id => id.toString() === (driver?._id || driver?.id)?.toString());
           if (!isDriverInGroup) return;
       }

       // Chèn trực tiếp đơn mới (hoặc cập nhật lại nếu đơn ưu tiên vừa chuyển sang đơn treo) vào danh sách
       setAvailableOrders(prev => {
          const exists = prev.find(o => o._id === newOrder._id);
          if (exists) return prev.map(o => o._id === newOrder._id ? newOrder : o);
          return [newOrder, ...prev];
       });
       
       // Global Alarm in App.jsx tự động lo khoản chuông
       
       if (Capacitor.isNativePlatform() && document.visibilityState !== 'visible') {
          // Bỏ qua tạo LocalNotification thủ công vì Firebase Push đã làm việc này
          // để tránh lỗi nhảy đúp 2 thông báo.
       }
    };

    const handleOrderLost = (e) => {
      const orderId = typeof e?.detail === 'string' ? e.detail : e?.detail?._id;
      if (orderId) {
        setAvailableOrders(prev => prev.filter(o => o._id !== orderId));
        setMyActiveOrders(prev => prev.filter(o => o._id !== orderId));
      }
    };

    const handleOrderAccepted = (e) => {
      const detail = e?.detail;
      const orderId = typeof detail === 'string' ? detail : detail?._id;
      if (orderId) {
        setAvailableOrders(prev => prev.filter(o => o._id !== orderId));
      }
      if (detail && typeof detail === 'object' && detail._id) {
        const assignedId = String(detail.assignedTo?._id || detail.assignedTo || '');
        const myId = String(driver?._id || driver?.id || '');
        if (assignedId && assignedId === myId) {
          setMyActiveOrders(prev => {
            const exists = prev.some(o => o._id === detail._id);
            if (exists) return prev.map(o => o._id === detail._id ? { ...o, ...detail } : o);
            return [detail, ...prev];
          });
        }
      }
    };

    const handleOrderPickedUpOrDelivering = (e) => {
      const updatedOrder = e?.detail;
      if (!updatedOrder || !updatedOrder._id) return;
      setMyActiveOrders(prev => prev.map(o => o._id === updatedOrder._id ? { ...o, ...updatedOrder } : o));
    };

    const handleOrderCompletedSocket = (e) => {
      const completedOrder = e?.detail;
      if (!completedOrder || !completedOrder._id) return;
      const assignedId = String(completedOrder.assignedTo?._id || completedOrder.assignedTo || '');
      const myId = String(driver?._id || driver?.id || '');
      if (assignedId && assignedId === myId) {
        setMyActiveOrders(prev => prev.filter(o => o._id !== completedOrder._id));
        setHistoryOrders(prev => [completedOrder, ...prev.filter(o => o._id !== completedOrder._id)].slice(0, 15));
      }
    };

    const handleOrderUpdated = (e) => {
      const updatedOrder = e.detail;
      if (!updatedOrder) return;
      
      const driverRate = driver?.commissionRate || 15;
      
      if (updatedOrder.status === 'PENDING') {
         // Lọc bỏ nếu đơn hàng đang được gán độc quyền cho nhóm tài xế gần nhất
         if (updatedOrder.pendingAssignTo && updatedOrder.pendingAssignTo.length > 0) {
             const isDriverInGroup = updatedOrder.pendingAssignTo.some(id => id.toString() === (driver?._id || driver?.id)?.toString());
             if (!isDriverInGroup) {
               setAvailableOrders(prev => prev.filter(o => o._id !== updatedOrder._id));
               return;
             }
         }

         if (updatedOrder.commissionRate != null && Number(updatedOrder.commissionRate) !== Number(driverRate)) {
             setAvailableOrders(prev => prev.filter(o => o._id !== updatedOrder._id));
         } else {
             setAvailableOrders(prev => {
                const exists = prev.find(o => o._id === updatedOrder._id);
                if (exists) return prev.map(o => o._id === updatedOrder._id ? updatedOrder : o);
                return [updatedOrder, ...prev];
             });
         }
      } else if (['ACCEPTED', 'PICKED_UP', 'DELIVERING'].includes(updatedOrder.status)) {
        setMyActiveOrders(prev => {
          return prev.map(o => o._id === updatedOrder._id ? { ...o, ...updatedOrder } : o);
        });
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadData(true); // Tải lại ngầm để cập nhật đơn khi vừa bật lại app
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    window.addEventListener('driver_new_order', handleNewOrder);
    window.addEventListener('driver_nearest_order_assignment', handleNewOrder);
    window.addEventListener('driver_force_assigned', loadBackground); // Lắng nghe sự kiện Gán Đơn
    window.addEventListener('driver_order_accepted', handleOrderAccepted);
    window.addEventListener('driver_order_cancelled', handleOrderLost);
    window.addEventListener('driver_order_deleted_event', handleOrderLost);
    window.addEventListener('driver_order_updated', handleOrderUpdated);
    window.addEventListener('driver_order_picked_up', handleOrderPickedUpOrDelivering);
    window.addEventListener('driver_order_delivering', handleOrderPickedUpOrDelivering);
    window.addEventListener('driver_order_completed', handleOrderCompletedSocket);
    window.addEventListener('driver_order_time_warning', loadBackground);

    const handleRainChanged = (e) => {
      if (e.detail) {
        setRainConfig(e.detail);
        loadData(true);
        if (e.detail.isEnabled) {
          showNotification(`🌧️ Chế độ mưa đã BẬT! Phụ phí +${(Number(e.detail.amount) || 5000).toLocaleString('vi-VN')}đ đã được cộng vào giá ship.`, 'success');
        } else {
          showNotification('☀️ Chế độ mưa đã TẮT. Phí ship các đơn chưa lấy hàng đã trở về bình thường.', 'info');
        }
      }
    };
    window.addEventListener('rain_mode_changed_event', handleRainChanged);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('refresh_data', loadForeground);
      window.removeEventListener('focus_available_orders', handleFocusAvailable);
      window.removeEventListener('driver_new_order', handleNewOrder);
      window.removeEventListener('driver_nearest_order_assignment', handleNewOrder);
      window.removeEventListener('driver_force_assigned', loadBackground);
      window.removeEventListener('driver_order_accepted', handleOrderAccepted);
      window.removeEventListener('driver_order_cancelled', handleOrderLost);
      window.removeEventListener('driver_order_deleted_event', handleOrderLost);
      window.removeEventListener('driver_order_updated', handleOrderUpdated);
      window.removeEventListener('driver_order_picked_up', handleOrderPickedUpOrDelivering);
      window.removeEventListener('driver_order_delivering', handleOrderPickedUpOrDelivering);
      window.removeEventListener('driver_order_completed', handleOrderCompletedSocket);
      window.removeEventListener('driver_order_time_warning', loadBackground);
      window.removeEventListener('rain_mode_changed_event', handleRainChanged);
    };
  }, [loadData, driver?._id, driver?.isOnline, driver?.commissionRate]);

  const handleReportRain = () => {
    if (reportingRain) return;
    if (rainConfig.isEnabled) {
      showNotification(`🌧️ Chế độ mưa hiện đang BẬT (+${(Number(rainConfig.amount) || 5000).toLocaleString('vi-VN')}đ/đơn)!`, 'info');
      return;
    }
    if (rainReportedRecently) {
      showNotification('Bạn vừa gửi báo mưa rồi! Vui lòng chờ Admin xác nhận.', 'info');
      return;
    }
    setShowRainConfirm(true);
  };

  const confirmReportRain = async () => {
    setShowRainConfirm(false);
    setReportingRain(true);
    try {
      const res = await reportRain();
      showNotification(res.message || 'Đã gửi báo mưa tới Admin thành công!');
      setRainReportedRecently(true);
      setTimeout(() => setRainReportedRecently(false), 3 * 60 * 1000);
    } catch (err) {
      showNotification(err.response?.data?.message || 'Không thể gửi báo mưa', 'error');
    } finally {
      setReportingRain(false);
    }
  };

  const handleAccept = async (directOrderId = null) => {
    const orderId = directOrderId || confirmAcceptOrder;
    if (!orderId) return;
    if (!directOrderId) setConfirmAcceptOrder(null);

    if (actionLoading) return; // Chặn bấm đúp Spam mạng
    setActionLoading(orderId);
    try {
      window.dispatchEvent(new CustomEvent('stop_alarm_event'));
      const res = await acceptOrder(orderId);
      if (res.success === false) {
        showNotification(res.message || 'Không thể nhận đơn', 'error');
        return;
      }
      const existing = availableOrders.find(o => o._id === orderId);
      const updatedOrder = res.data || (existing ? { ...existing, status: 'ACCEPTED', acceptedAt: new Date().toISOString() } : null);
      setAvailableOrders(prev => prev.filter(o => o._id !== orderId));
      if (updatedOrder) {
        setMyActiveOrders(prev => [updatedOrder, ...prev.filter(o => o._id !== orderId)]);
      }
      showNotification('Nhận đơn thành công!');
    } catch (err) {
      showNotification(err.response?.data?.message || 'Không thể nhận đơn', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleAction = async (orderId, action) => {
    if (actionLoading) return; // Chặn bấm đúp nhiều lần Giao Xong
    setActionLoading(orderId);
    window.dispatchEvent(new CustomEvent('stop_alarm_event'));
    window.dispatchEvent(new CustomEvent('stop_warning_alarm_event'));
    try {
      const res = action === 'pickup'
        ? await pickedUpOrder(orderId)
        : await completeOrder(orderId);

      if (res && res.success === false) {
        showNotification(res.message || 'Thao tác thất bại', 'error');
        return;
      }

      if (action === 'pickup') {
        setMyActiveOrders(prev => prev.map(o =>
          o._id === orderId
            ? { ...o, ...(res?.data || {}), status: 'PICKED_UP', pickedUpAt: res?.data?.pickedUpAt || new Date().toISOString() }
            : o
        ));
        showNotification('Đã xác nhận lấy hàng!');
      } else if (action === 'complete') {
        const currentOrder = myActiveOrders.find(o => o._id === orderId);
        const completedOrder = res?.data || (currentOrder ? { ...currentOrder, status: 'COMPLETED', deliveredAt: new Date().toISOString() } : null);
        setMyActiveOrders(prev => prev.filter(o => o._id !== orderId));
        if (completedOrder) {
          setHistoryOrders(prev => [completedOrder, ...prev.filter(o => o._id !== orderId)].slice(0, 15));
        }
        navigate(`/order/${orderId}`, { state: { from: '/', showCompletion: true } });
        // Đồng bộ doanh thu và hồ sơ ngầm không chặn UI
        getDriverRevenue().then(revRes => {
          if (revRes?.success && revRes.data) {
            setDailyStats({
              fee: revRes.data.dailyFee || 0,
              orders: revRes.data.dailyOrders != null
                ? revRes.data.dailyOrders
                : (revRes.data.todayOrders != null ? revRes.data.todayOrders : 0)
            });
          }
        }).catch(() => {});
        loadProfile();
      }
    } catch (err) {
      showNotification(err.response?.data?.message || 'Thao tác thất bại', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const toggleOnline = async () => {
    if (isOnlineToggling) return;

    if (!driver?.isOnline && driver?.status === 'pending') {
      setShowPendingModal(true);
      return;
    }

    if (!driver?.isOnline && driver?.idleLockedUntil && new Date(driver.idleLockedUntil).getTime() > Date.now()) {
      const remainMins = Math.ceil((new Date(driver.idleLockedUntil).getTime() - Date.now()) / 60000);
      showNotification(`Tài khoản đang bị tạm khóa do treo app! Còn khoảng ${remainMins} phút.`, 'error');
      return;
    }

    setIsOnlineToggling(true);
    try {
      const newStatus = !driver?.isOnline;
      await setOnline(newStatus);
      showNotification(newStatus ? 'Bạn đang ONLINE - Nhận đơn ngay!' : 'Bạn đã OFFLINE');
      // Request push when going online
      if (newStatus) {
        try {
          const token = await requestFirebaseToken();
          if (token) {
            await api.post('/api/auth/fcm-token', { token });
          }
        } catch (e) {
          console.error("Push Token Error:", e);
        }
      }
    } catch (err) {
      showNotification(err.response?.data?.message || err.message || 'Lỗi không xác định', 'error');
    } finally {
      setTimeout(() => setIsOnlineToggling(false), 800);
    }
  };

  const handleUpdateProfile = async (data) => {
    try {
      await updateMyProfile(data);
      showNotification('Cập nhật hồ sơ thành công!');
      setEditModal(false);
      setTimeout(() => loadProfile(), 500);
    } catch (err) {
      showNotification(err.response?.data?.message || 'Lỗi cập nhật', 'error');
    }
  };

  return (
    <div className="driver-redesign driver-home h-full flex flex-col overflow-hidden relative">
      {/* Toast */}
      {showToast && (
        <div className={`fixed safe-top left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-full shadow-sm text-white font-medium ${
          showToast.type === 'error' ? 'bg-red-500' : 'bg-green-500'
        }`}>
          {showToast.message}
        </div>
      )}

      <DriverHeader onToggle={toggleOnline} busy={isOnlineToggling} statusLabel={driver?.idleLockedUntil && new Date(driver.idleLockedUntil).getTime() > Date.now() ? 'Đang khóa' : driver?.isOnline ? (gpsStatus === 'TRACKING' ? 'Đang nhận đơn' : gpsStatus === 'FINDING' ? 'Đang dò GPS' : 'Lỗi GPS') : 'Đang nghỉ'} />
      <div className="driver-home-overview">
        <TetBanner />
        <div className="driver-home-stats">
          <button onClick={() => navigate('/my-orders?tab=history')}><small>Đã hoàn thành <CheckCircle2 size={14} /></small><strong>{dailyStats.orders}</strong> <span>hôm nay</span></button>
          <button className="driver-income" onClick={() => navigate('/earnings?tab=revenue')}><small>Thu nhập hôm nay <span>›</span></small><strong>{dailyStats.fee.toLocaleString('vi-VN')} đ</strong></button>
        </div>
        <div className="driver-home-tools">
          <button onClick={() => setShowScheduleModal(true)}><ClipboardList size={14} />Lịch ca</button>
          <button onClick={handleReportRain} disabled={!rainConfig.isEnabled && (reportingRain || rainReportedRecently)}><CloudRain size={14} />{rainConfig.isEnabled ? `Đang mưa +${Number(rainConfig.amount || 5000).toLocaleString('vi-VN')}đ` : reportingRain ? 'Đang gửi…' : rainReportedRecently ? 'Đã báo mưa' : 'Báo mưa'}</button>
        </div>
      </div>
      <div className="driver-tabs" role="tablist" aria-label="Đơn hàng trang chủ">
        <button role="tab" aria-selected={filter === 'available'} onClick={() => switchToTab('available')}><Inbox size={15} />Chờ nhận ({availableOrders.length})</button>
        <button role="tab" aria-selected={filter === 'active'} onClick={() => switchToTab('active')}><Truck size={15} />Đang giao ({myActiveOrders.length})</button>
        <button role="tab" aria-selected={filter === 'history'} onClick={() => switchToTab('history')}><ClipboardList size={15} />Lịch sử</button>
      </div>

      {/* Swipeable Content Container - Khóa trục dọc/ngang độc lập, không xung đột 2 thanh cuộn */}
      <div 
        ref={scrollRef}
        className="flex-1 min-h-0 w-full overflow-hidden relative mb-[84px]"
        onTouchStart={handleTabTouchStart}
        onTouchMove={handleTabTouchMove}
        onTouchEnd={handleTabTouchEnd}
        onTouchCancel={handleTabTouchEnd}
      >
        <div
          ref={trackRef}
          className="flex h-full items-start"
          style={{
            width: '300%',
            transform: `translate3d(-${activeTabIndex * (100 / 3)}%, 0, 0)`,
            transition: 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
            willChange: 'transform'
          }}
        >
        
        {/* TAB 1: CHỜ NHẬN */}
        <div
          className={`driver-tab-panel w-1/3 h-full shrink-0 ${
            viewMode === 'map' && driver?.isOnline
              ? 'overflow-hidden p-0 relative'
              : 'overflow-y-auto overflow-x-hidden px-4 py-3'
          }`}
          style={viewMode === 'map' && driver?.isOnline ? { touchAction: 'none' } : { WebkitOverflowScrolling: 'touch', overscrollBehaviorY: 'contain', touchAction: 'pan-y' }}
        >
          {loading ? (
            <div className="flex justify-center py-12">
              <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : !driver?.isOnline ? (
            <div className="mx-auto max-w-lg sm:max-w-xl pb-6"><OfflineCard onToggle={toggleOnline} busy={isOnlineToggling} /></div>
          ) : viewMode === 'map' ? (
            /* VIEW BẢN ĐỒ VỪA VẶN HOÀN TOÀN KHUNG NHÌN, KHÔNG BỊ CUỘN TRANG */
            <div className="w-full h-full relative no-swipe overflow-hidden">
              <DriverOrderMap
                orders={availableOrders}
                orderCooldowns={orderCooldowns}
                driverCoords={currentCoords || (driver?.currentLocation?.lat ? { lat: Number(driver.currentLocation.lat), lng: Number(driver.currentLocation.lng) } : null)}
                onAcceptOrder={(orderId) => {
                  driver?.isPriority5s ? handleAccept(orderId) : setConfirmAcceptOrder(orderId);
                }}
                onRefresh={() => loadData(true)}
                onClose={() => setViewMode('list')}
              />
            </div>
          ) : (
            <div className="mx-auto max-w-lg sm:max-w-xl pb-6">
              {/* THANH CHUYỂN ĐỔI CHẾ ĐỘ XEM: DANH SÁCH / BẢN ĐỒ */}
              <div className="flex items-center justify-between mb-3 bg-white p-1.5 px-3 rounded-2xl border border-surface-200 shadow-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-black text-surface-700">
                    📦 Có {availableOrders.length} đơn có sẵn
                  </span>
                </div>
                <div className="flex items-center gap-1 bg-surface-100 p-0.5 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className="px-3 py-1 text-xs font-black rounded-lg transition-all bg-white text-brand-600 shadow-xs"
                  >
                    📋 Danh sách
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('map')}
                    className="px-3 py-1 text-xs font-black rounded-lg transition-all flex items-center gap-1 text-surface-600 hover:text-brand-600"
                  >
                    <Map size={13} /> Bản đồ
                  </button>
                </div>
              </div>

              {availableOrders.length > 0 ? (
                <>
                  {availableOrders.map(order => (
                    <OrderCard 
                      key={order._id} 
                      order={order} 
                      isFulltimeDriver={driver?.driverType !== 'PARTTIME'}
                      onAccept={() => { (driver?.isPriority5s || driver?.driverType !== 'PARTTIME') ? handleAccept(order._id) : setConfirmAcceptOrder(order._id) }} 
                      loading={actionLoading === order._id || confirmAcceptOrder === order._id} 
                    />
                  ))}
                </>
              ) : (
                <div className="text-center py-12 text-surface-400 flex flex-col items-center">
                  <Hourglass size={48} strokeWidth={1} className="mb-4 text-surface-300" />
                  <p className="font-medium text-surface-600">Không có đơn hàng nào</p>
                  <p className="text-sm mt-1">Đơn mới sẽ xuất hiện tại đây</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* TAB 2: ĐANG GIAO */}
        <div
          className="driver-tab-panel w-1/3 h-full shrink-0 overflow-y-auto overflow-x-hidden px-4 py-3"
          style={{ WebkitOverflowScrolling: 'touch', overscrollBehaviorY: 'contain', touchAction: 'pan-y' }}
        >
          <div className="mx-auto max-w-lg sm:max-w-xl pb-6">
            {loading ? (
              <div className="flex justify-center py-12">
                <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : myActiveOrders.length > 0 ? (
              <>
                <p className="text-surface-500 text-sm mb-3 font-medium">Đơn đang giao</p>
                {myActiveOrders.map(order => (
                  <ActiveOrderCard key={order._id} order={order} onAction={handleAction} loading={actionLoading === order._id} />
                ))}
              </>
            ) : (
              <div className="text-center py-12 text-surface-400 flex flex-col items-center">
                <Package size={48} strokeWidth={1} className="mb-4 text-surface-300" />
                <p className="font-medium text-surface-600">Chưa có đơn đang giao</p>
                <p className="text-sm mt-1">Nhận đơn mới ở tab "Chờ nhận"</p>
              </div>
            )}
          </div>
        </div>

        {/* TAB 3: LỊCH SỬ KHU TRÚ */}
        <div
          className="driver-tab-panel w-1/3 h-full shrink-0 overflow-y-auto overflow-x-hidden px-4 py-3"
          style={{ WebkitOverflowScrolling: 'touch', overscrollBehaviorY: 'contain', touchAction: 'pan-y' }}
        >
          <div className="mx-auto max-w-lg sm:max-w-xl pb-6">
            {loading ? (
              <div className="flex justify-center py-12">
                <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : historyOrders.length > 0 ? (
              <>
                <p className="text-surface-500 text-sm mb-3 font-medium">Lịch sử đơn (Gần đây nhất)</p>
                {historyOrders.map(order => <DriverOrderSummary key={order._id} order={order} from="/" />)}
                <button onClick={() => navigate('/my-orders')} className="w-full text-center py-3 text-brand-600 font-bold bg-surface-50 rounded-xl mt-2 active:bg-surface-100">
                  Xem toàn bộ lịch sử đơn
                </button>
              </>
            ) : (
              <div className="text-center py-12 text-surface-400 flex flex-col items-center">
                <ClipboardList size={48} strokeWidth={1} className="mb-4 text-surface-300" />
                <p className="font-medium text-surface-600">Chưa có lịch sử</p>
              </div>
            )}
          </div>
        </div>

        </div>
      </div>

      <DriverNav />

      <WeeklyScheduleModal 
        isOpen={showScheduleModal} 
        onClose={() => setShowScheduleModal(false)} 
        onScheduleUpdated={() => loadData(true)} 
      />
      <DriverProfileModal
        isOpen={editModal}
        onClose={() => setEditModal(false)}
        driver={driver}
        onSave={handleUpdateProfile}
      />

      <ConfirmModal 
        isOpen={!!confirmAcceptOrder}
        title="Xác Nhận Nhận Đơn"
        message="Bạn có chắc chắn muốn lấy đơn này không?"
        confirmText="Xác nhận"
        cancelText="Hủy"
        onConfirm={() => { handleAccept(); }}
        onCancel={() => setConfirmAcceptOrder(null)}
      />

      <ConfirmModal 
        isOpen={logoutModal}
        title="Xác nhận đăng xuất"
        message="Phiên làm việc hiện tại của bạn sẽ bị kết thúc. Bạn có chắc chắn muốn thoát ra không?"
        onConfirm={() => { setLogoutModal(false); logout(); }}
        onCancel={() => setLogoutModal(false)}
        confirmText="Đăng xuất"
        isDestructive={true}
      />

      <ConfirmModal 
        isOpen={showPendingModal}
        title="Tài khoản chưa được duyệt"
        message="Vui lòng liên hệ Admin để được phê duyệt và trở thành tài xế chính thức của AloShipp."
        onConfirm={() => {
          setShowPendingModal(false);
          window.location.href = "tel:0765120777";
        }}
        onCancel={() => setShowPendingModal(false)}
        confirmText="Liên hệ ngay"
        cancelText="Đóng"
        isDestructive={false}
      />

      {/* Rain Report Confirm Modal */}
      <ConfirmModal
        isOpen={showRainConfirm}
        title="Báo trời mưa tới Admin?"
        message="Hệ thống sẽ gửi thông báo và chuông báo động tới Admin để xác nhận và kích hoạt phụ phí mưa (+5.000đ hoặc mức cấu hình) cộng trực tiếp vào tiền ship cho tất cả các đơn hàng."
        confirmText="Báo mưa ngay"
        cancelText="Đóng"
        onConfirm={confirmReportRain}
        onCancel={() => setShowRainConfirm(false)}
        isDestructive={false}
      />

      {/* PROMINENT DISCLOSURE MODAL FOR GOOGLE PLAY */}
      {showLocationDisclosure && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden shadow-sm animate-fade-in-up">
            <div className="bg-brand-600 p-4 text-center">
              <MapPin size={48} className="mx-auto text-white mb-2" />
              <h3 className="text-lg font-black text-white uppercase tracking-wide">Yêu Cầu Quyền Vị Trí</h3>
            </div>
            <div className="p-5">
              <p className="text-sm text-surface-700 leading-relaxed mb-4 text-justify font-medium">
                Ứng dụng <b>AloShipp Driver</b> thu thập dữ liệu vị trí để cho phép hệ thống điều phối đơn hàng, tính toán quãng đường và theo dõi lộ trình giao hàng <b className="text-brand-600">ngay cả khi ứng dụng bị đóng hoặc không sử dụng.</b>
              </p>
              <div className="flex gap-3 mt-6">
                <button
                  onClick={handleDeclineDisclosure}
                  className="flex-1 py-3 px-4 bg-surface-100 text-surface-600 font-bold rounded-xl active:bg-surface-200 transition-colors"
                >
                  Từ chối
                </button>
                <button
                  onClick={handleAcceptDisclosure}
                  className="flex-1 py-3 px-4 bg-brand-600 text-white font-bold rounded-xl active:bg-brand-700 transition-colors shadow-sm"
                >
                  Đồng ý
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
