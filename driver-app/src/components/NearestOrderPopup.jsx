import DriverCashBreakdown from './DriverCashBreakdown';
import ShippingPayerBadge from './ShippingPayerBadge';
import { money, orderFee } from '../utils/orderPresentation';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { acceptOrder, rejectNearestAssignment } from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function NearestOrderPopup() {
  const { driver, loadProfile } = useAuth();
  const [confirmOrderId, setConfirmOrderId] = useState(null);
  const [order, setOrder] = useState(null);
  const [timeLeft, setTimeLeft] = useState(30);
  const [initialTime, setInitialTime] = useState(30);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const handleAssignment = (e) => {
      const newOrder = e.detail;
      if (newOrder) {
        setConfirmOrderId(null);
        setOrder(newOrder);
        const timeout = newOrder.timeoutDuration || 30;
        setTimeLeft(timeout);
        setInitialTime(timeout);
      }
    };

    const handleOrderAccepted = (e) => {
      const acceptedOrder = e.detail;
      if (order && (acceptedOrder._id === order._id || acceptedOrder.id === order.id || acceptedOrder._id === order.id)) {
        // Nếu người khác đã nhận đơn này, tự động ẩn popup
        setOrder(null);
        window.dispatchEvent(new CustomEvent('stop_alarm_event'));
      }
    };
    
    window.addEventListener('driver_nearest_order_assignment', handleAssignment);
    window.addEventListener('driver_order_accepted', handleOrderAccepted);
    
    return () => {
      window.removeEventListener('driver_nearest_order_assignment', handleAssignment);
      window.removeEventListener('driver_order_accepted', handleOrderAccepted);
    };
  }, [order]);

  useEffect(() => {
    if (!order) return;
    
    if (timeLeft <= 0) {
      handleReject(true); // Auto reject when timeout
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft(prev => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft, order]);

  const handleAccept = async () => {
    if (loading || !order || timeLeft <= 0) return;
    if (driver?.isPriority5s !== true && confirmOrderId !== (order._id || order.id)) {
      setConfirmOrderId(order._id || order.id);
      return;
    }
    setConfirmOrderId(null);
    setLoading(true);
    try {
      const res = await acceptOrder(order._id || order.id);
      if (res && res.success === false) {
        alert(res.message || 'Không thể nhận đơn!');
        if (!String(res.message || '').includes('10 giây')) {
          setOrder(null);
          window.dispatchEvent(new CustomEvent('stop_alarm_event'));
        }
        return;
      }
      window.dispatchEvent(new CustomEvent('stop_alarm_event'));
      if (res?.data) {
        window.dispatchEvent(new CustomEvent('driver_order_accepted', { detail: res.data }));
      }
      setOrder(null);
      navigate(`/order/${order._id || order.id}`, { state: { from: '/' } });
    } catch (err) {
      const errMsg = err.response?.data?.message || 'Lỗi khi nhận đơn!';
      alert(errMsg);
      // Giữ lại popup nếu là lỗi 10s, còn nếu đơn đã bị hủy hoặc người khác nhận mất thì tắt popup
      if (!String(errMsg).includes('10 giây')) {
        setOrder(null);
        window.dispatchEvent(new CustomEvent('stop_alarm_event'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleReject = async (isTimeout = false) => {
    if (loading) return;
    setLoading(true);
    window.dispatchEvent(new CustomEvent('stop_alarm_event'));
    const rejectedOrderId = order?._id || order?.id;
    if (rejectedOrderId) {
      window.dispatchEvent(new CustomEvent('driver_order_cancelled', { detail: rejectedOrderId }));
    }
    setOrder(null);
    try {
      await rejectNearestAssignment(rejectedOrderId);
    } catch (err) {
      console.log('Lỗi khi từ chối đơn:', err);
    } finally {
      setLoading(false);
    }
  };

  if (!order) return null;

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white w-full max-w-sm rounded-2xl shadow-sm overflow-hidden transform transition-all scale-100">
        <div className="bg-brand-600 p-4 text-center relative overflow-hidden">
          <div className="absolute top-0 right-0 -mr-4 -mt-4 w-16 h-16 rounded-full bg-white opacity-20 animate-ping"></div>
          <h3 className="text-white font-bold text-lg relative z-10 flex items-center justify-center gap-2">
            {order.isVipAssigning ? '⭐ ĐƠN HÀNG ƯU TIÊN' : '🚀 ĐƠN MỚI GẦN BẠN'}
          </h3>
          <p className="text-brand-100 text-sm mt-1 relative z-10 font-medium">
            {order.isVipAssigning ? 'Đặc quyền dành riêng cho bạn!' : 'Bạn là tài xế gần nhất!'}
          </p>
        </div>
        
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-center gap-2 pb-1">
            {order.createdBy && !order.customerId ? (
              <span className="bg-surface-100 text-brand-700 px-2.5 py-1 rounded-lg text-xs font-extrabold border border-surface-200 inline-flex items-center gap-1">
                🎧 ĐƠN ĐIỀU PHỐI LÊN ĐƠN
              </span>
            ) : (
              <span className="bg-surface-100 text-brand-700 px-2.5 py-1 rounded-lg text-xs font-extrabold border border-surface-200 inline-flex items-center gap-1">
                📱 ĐƠN KHÁCH ĐẶT QUA APP • Liên hệ xác nhận đơn
              </span>
            )}
          </div>

          <div className="flex items-center justify-between border-b pb-3">
             <div className="text-xs text-surface-500 font-medium uppercase">Thu hộ (COD)</div>
             <div className="font-bold text-lg text-surface-800">
               {order.codAmount > 0 ? `${order.codAmount.toLocaleString('vi-VN')}đ` : 'Không thu'}
             </div>
          </div>
          
          <div className="flex items-center justify-between border-b pb-3">
             <div className="text-xs text-surface-500 font-medium uppercase">Cước trước giảm (gồm phụ phí)</div>
               <div className="font-bold text-xl text-green-600 flex flex-col items-end">
                 {orderFee(order) > 0 ? money(orderFee(order)) : 'Thỏa thuận'}
                 <ShippingPayerBadge order={order} />
               </div>
          </div>
          
          <DriverCashBreakdown order={order} />
          <div className="space-y-3 pt-2">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 w-6 h-6 rounded-full bg-surface-100 flex items-center justify-center shrink-0">
                <span className="text-[10px]">📍</span>
              </div>
              <div>
                <div className="text-[10px] font-bold text-brand-600 uppercase tracking-wider mb-0.5">Điểm lấy hàng</div>
                <div className="text-sm font-semibold text-surface-700 leading-tight">
                  {order.pickupAddress}
                </div>
              </div>
            </div>
            
            {order.deliveryAddress && (
              <div className="flex items-start gap-3">
                <div className="mt-0.5 w-6 h-6 rounded-full bg-orange-100 flex items-center justify-center shrink-0">
                  <span className="text-[10px]">🏁</span>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-orange-600 uppercase tracking-wider mb-0.5">Điểm giao hàng</div>
                  <div className="text-sm font-medium text-surface-600 leading-tight">
                    {order.deliveryAddress}
                  </div>
                </div>
              </div>
            )}
          </div>
          
          {/* Progress Bar Countdown */}
          <div className="mt-5 relative h-1.5 bg-surface-100 rounded-full overflow-hidden">
             <div 
               className={`absolute top-0 left-0 h-full rounded-full transition-all duration-1000 ease-linear ${timeLeft <= (initialTime * 0.3) ? 'bg-red-500' : 'bg-brand-500'}`}
               style={{ width: `${(timeLeft / initialTime) * 100}%` }}
             ></div>
          </div>
          <div className="text-center text-xs font-bold mt-2 text-surface-500">
            Còn lại <span className={timeLeft <= (initialTime * 0.3) ? 'text-red-500 text-sm' : 'text-brand-600 text-sm'}>{timeLeft}</span> giây để nhận đơn
          </div>
        </div>

        {confirmOrderId === (order._id || order.id) && <p role="status" className="px-4 pt-3 text-sm font-semibold text-surface-700">Bạn có chắc chắn muốn nhận đơn này không?</p>}
        <div className="p-4 bg-surface-50 flex gap-3">
          <button
            onClick={() => confirmOrderId ? setConfirmOrderId(null) : handleReject(false)}
            disabled={loading}
            className="flex-1 py-3 px-4 bg-white border-2 border-surface-200 text-surface-600 font-bold rounded-xl active:scale-95 transition-transform"
          >
            {confirmOrderId ? 'Hủy' : '❌ BỎ QUA'}
          </button>
          <button
            onClick={handleAccept}
            disabled={loading}
            className="flex-[2] py-3 px-4 bg-brand-600 text-white font-bold rounded-xl shadow-sm active:scale-95 transition-transform flex items-center justify-center"
          >
            {loading ? 'ĐANG NHẬN ĐƠN...' : confirmOrderId ? 'Xác nhận nhận đơn' : '✅ NHẬN ĐƠN NGAY'}
          </button>
        </div>
      </div>
    </div>
  );
}
