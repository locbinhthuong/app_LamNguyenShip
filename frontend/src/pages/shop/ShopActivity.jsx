import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Clock, PackageCheck, Truck, CheckCircle, XCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, getFullImageUrl } from '../../services/api';

const ShopActivity = () => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchOrders = async () => {
    try {
      let myOrders = [];
      let incomingOrders = [];
      try {
        const res = await api.get('/orders/customer/my');
        if (res.data?.success && Array.isArray(res.data.data)) {
          myOrders = res.data.data;
        }
      } catch (e) {
        console.error('Lỗi lấy đơn tự tạo:', e);
      }

      try {
        const resInc = await api.get('/merchant/orders');
        if (resInc.data?.success && Array.isArray(resInc.data.data)) {
          incomingOrders = resInc.data.data;
        }
      } catch (e) {
        // Quán chưa có đơn merchant
      }

      const orderMap = new Map();
      [...incomingOrders, ...myOrders].forEach(o => {
        if (o && o._id && !orderMap.has(o._id)) {
          orderMap.set(o._id, o);
        }
      });
      const combined = Array.from(orderMap.values()).sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );

      setOrders(combined);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();

    const handleRefresh = (e) => {
      fetchOrders();
    };

    const handleDeleted = (e) => {
      if (typeof e.detail === 'string') {
        setOrders(prev => prev.filter(o => o._id !== e.detail));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchOrders();
      }
    };

    window.addEventListener('refresh_orders_data', handleRefresh);
    window.addEventListener('order_deleted_event', handleDeleted);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('refresh_orders_data', handleRefresh);
      window.removeEventListener('order_deleted_event', handleDeleted);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const getStatusConfig = (order) => {
    const { status, serviceType } = order;
    switch(status) {
      case 'WAITING_SHOP': return { text: 'Chờ quán xác nhận', color: 'text-amber-600', bg: 'bg-amber-50', icon: <Clock size={16}/> };
      case 'DRAFT': return { text: order.adminReviewed && order.deliveryFee > 0 ? 'Chờ Xác Nhận Giá' : 'Đang Tính Phí', color: 'text-purple-500', bg: 'bg-purple-50', icon: <Clock size={16}/> };
      case 'PENDING': return { text: 'Đang chờ xế', color: 'text-blue-500', bg: 'bg-blue-50', icon: <Clock size={16}/> };
      case 'ACCEPTED': return { text: 'Đã có xế nhận', color: 'text-blue-500', bg: 'bg-blue-50', icon: <Truck size={16}/> };
      case 'PICKED_UP': return { text: serviceType === 'DAT_XE' ? 'Xế đã đón khách' : serviceType === 'MUA_HO' ? 'Xế đã mua hàng' : 'Xế đã lấy hàng', color: 'text-indigo-500', bg: 'bg-indigo-50', icon: <PackageCheck size={16}/> };
      case 'DELIVERING': return { text: serviceType === 'DAT_XE' ? 'Đang trên đường' : 'Đang trên đường giao', color: 'text-blue-600', bg: 'bg-blue-100', icon: <Truck size={16}/> };
      case 'COMPLETED': return { text: 'Đã hoàn thành', color: 'text-green-500', bg: 'bg-green-50', icon: <CheckCircle size={16}/> };
      case 'CANCELLED': return { text: 'Đã hủy', color: 'text-red-500', bg: 'bg-red-50', icon: <XCircle size={16}/> };
      default: return { text: 'Không rõ', color: 'text-gray-500', bg: 'bg-gray-100', icon: <Clock size={16}/> };
    }
  };

  const [filter, setFilter] = useState('pending');
  const scrollRef = useRef(null);

  const pendingOrders = orders.filter(o => ['WAITING_SHOP', 'DRAFT', 'PENDING', 'ACCEPTED'].includes(o.status));
  const activeOrders = orders.filter(o => ['PICKED_UP', 'DELIVERING'].includes(o.status));
  const historyOrders = orders.filter(o => ['COMPLETED', 'CANCELLED'].includes(o.status));

  const renderOrder = (order) => {
    const statusCfg = getStatusConfig(order);
    return (
      <div 
        key={order._id} 
        className="bg-white p-4 rounded-2xl border border-gray-100 relative overflow-hidden cursor-pointer active:scale-[0.98] transition-all mb-4 shadow-none"
        onClick={() => navigate(`/shop/order/${order._id}`)}
      >
        {/* Status Bar */}
        <div className={`absolute top-0 left-0 w-1.5 h-full ${statusCfg.bg.replace('bg-', 'bg-').replace('-50', '-500')}`}></div>
        
        <div className="flex justify-between items-center mb-3 pl-2">
          <div className="flex flex-col">
            <span className="text-sm font-bold text-gray-800">
              {order.serviceType === 'GIAO_HANG' ? 'Giao Hàng' :
               order.serviceType === 'DON_GHEP' ? 'Đơn Ghép' :
               order.serviceType === 'ALOFOOD' ? 'AloFood' :
               order.serviceType === 'DAT_XE' ? (order.subServiceType === 'XE_OM' ? 'Chở Khách' : order.subServiceType === 'LAI_HO_OTO' ? 'Lái Hộ Ô Tô' : 'Lái Hộ Xe Máy') :
               order.serviceType === 'DIEU_PHOI' ? (order.subServiceType === 'NAP_TIEN' ? 'Nạp Tiền' : order.subServiceType === 'RUT_TIEN' ? 'Rút Tiền' : 'Điều Phối') :
               'Mua Hộ'}
            </span>
            <span className="text-xs text-gray-400">{new Date(order.createdAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })}</span>
          </div>
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${statusCfg.bg} ${statusCfg.color}`}>
            {statusCfg.icon}
            {statusCfg.text}
          </div>
        </div>

        <div className="space-y-2 pl-2 border-t border-gray-50 pt-3">
          <div className="flex items-start gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5"></div>
            <p className="text-xs text-gray-600 line-clamp-1 flex-1 font-medium">{order.pickupAddress}</p>
          </div>
          {order.deliveryAddress && (
            <div className="flex items-start gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-sky-500 mt-1.5"></div>
              <p className="text-xs text-gray-600 line-clamp-1 flex-1 font-medium">{order.deliveryAddress}</p>
            </div>
          )}
        </div>

        {order.assignedTo && order.status !== 'CANCELLED' && (
          <div className="mt-4 bg-blue-50/50 rounded-xl p-3 border border-blue-50 flex items-center justify-between ml-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 bg-blue-200 rounded-full flex items-center justify-center text-sm font-bold text-blue-700 overflow-hidden shrink-0 border border-white">
                {order.assignedTo.avatar ? (
                  <img
                    src={getFullImageUrl(order.assignedTo.avatar)}
                    alt={order.assignedTo.name}
                    className="w-full h-full object-cover"
                    onError={(e) => { e.target.onerror = null; e.target.style.display = 'none'; }}
                  />
                ) : (
                  order.assignedTo.name?.charAt(0) || '🛵'
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-gray-800 truncate">{order.assignedTo.name}</p>
                <p className="text-xs font-semibold text-blue-600 uppercase">
                  {order.assignedTo.licensePlate || order.assignedTo.vehiclePlate || 'Tài xế nhận đơn'}
                </p>
              </div>
            </div>
            <a href={`tel:${order.assignedTo.phone}`} onClick={(e) => e.stopPropagation()} className="bg-white border border-blue-200 text-blue-600 px-3 py-1 rounded-full text-xs font-bold z-10 shrink-0">
              Gọi
            </a>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col min-h-screen w-full bg-gray-50 font-sans overflow-hidden">
      <div className="ui-page-header shrink-0 bg-white px-4 py-3 safe-pt relative z-40 flex items-center justify-center border-b border-gray-100 shadow-none">
        <span className="font-bold text-gray-800 text-lg">Hoạt động đơn hàng</span>
      </div>
      
      {/* Tabs */}
      <div className="shrink-0 sticky top-0 z-30 flex bg-white border-b border-gray-200">
        <button
          className={`flex-1 py-3 text-xs font-bold transition-all ${filter === 'pending' ? 'border-b-2 border-blue-600 text-blue-600' : 'text-gray-500'}`}
          onClick={() => { setFilter('pending'); scrollRef.current?.scrollTo({ left: 0, behavior: 'smooth' }); }}
        >
          Đang xử lý ({pendingOrders.length})
        </button>
        <button
          className={`flex-1 py-3 text-xs font-bold transition-all ${filter === 'active' ? 'border-b-2 border-blue-600 text-blue-600' : 'text-gray-500'}`}
          onClick={() => {
            setFilter('active');
            const w = scrollRef.current?.clientWidth || window.innerWidth;
            scrollRef.current?.scrollTo({ left: w, behavior: 'smooth' });
          }}
        >
          Đang giao ({activeOrders.length})
        </button>
        <button
          className={`flex-1 py-3 text-xs font-bold transition-all ${filter === 'history' ? 'border-b-2 border-blue-600 text-blue-600' : 'text-gray-500'}`}
          onClick={() => {
            setFilter('history');
            const w = scrollRef.current?.clientWidth || window.innerWidth;
            scrollRef.current?.scrollTo({ left: w * 2, behavior: 'smooth' });
          }}
        >
          Lịch sử ({historyOrders.length})
        </button>
      </div>

      {/* Swipeable container */}
      <div 
        ref={scrollRef}
        className="flex-1 w-full overflow-x-auto snap-x snap-mandatory hide-scrollbar flex items-start"
        onScroll={(e) => {
          const w = e.target.offsetWidth;
          const idx = Math.round(e.target.scrollLeft / w);
          if (idx === 0 && filter !== 'pending') setFilter('pending');
          if (idx === 1 && filter !== 'active') setFilter('active');
          if (idx === 2 && filter !== 'history') setFilter('history');
        }}
      >
        <div className="w-full h-full shrink-0 snap-center overflow-y-auto p-4" style={{ minWidth: '100%' }}>
          {loading ? (
            <div className="text-center text-gray-500 mt-10">Đang tải...</div>
          ) : pendingOrders.length === 0 ? (
            <div className="text-center text-gray-500 mt-10 flex flex-col items-center">
              <span className="text-4xl mb-3">📭</span>
              <p>Không có đơn đang xử lý.</p>
              <button onClick={() => navigate('/shop/book')} className="mt-4 bg-blue-100 text-blue-600 px-4 py-2 rounded-full font-bold">Đặt đơn mới</button>
            </div>
          ) : (
            pendingOrders.map(renderOrder)
          )}
        </div>

        <div className="w-full h-full shrink-0 snap-center overflow-y-auto p-4" style={{ minWidth: '100%' }}>
          {loading ? (
            <div className="text-center text-gray-500 mt-10">Đang tải...</div>
          ) : activeOrders.length === 0 ? (
            <div className="text-center text-gray-500 mt-10 flex flex-col items-center">
              <span className="text-4xl mb-3">🛵</span>
              <p>Không có đơn đang giao.</p>
            </div>
          ) : (
            activeOrders.map(renderOrder)
          )}
        </div>

        <div className="w-full h-full shrink-0 snap-center overflow-y-auto p-4" style={{ minWidth: '100%' }}>
          {loading ? (
            <div className="text-center text-gray-500 mt-10">Đang tải...</div>
          ) : historyOrders.length === 0 ? (
            <div className="text-center text-gray-500 mt-10 flex flex-col items-center">
              <span className="text-4xl mb-3">📋</span>
              <p>Không có lịch sử đơn hàng.</p>
            </div>
          ) : (
            historyOrders.map(renderOrder)
          )}
        </div>
      </div>
    </div>
  );
};

export default ShopActivity;
