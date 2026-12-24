import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bike, Inbox, History, RefreshCw, ClipboardList } from 'lucide-react';
import { getMyOrders, getAvailableOrders, getDriverRevenue } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { DriverHeader, DriverNav } from '../components/DriverShell';
import DriverOrderSummary from '../components/DriverOrderSummary';
import OrderStatistics from '../components/OrderStatistics';

export default function MyOrders() {
  const { driver } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = ['all', 'active', 'pending', 'history'].includes(searchParams.get('tab')) ? searchParams.get('tab') : 'active';
  const [orders, setOrders] = useState([]);
  const [available, setAvailable] = useState([]);
  const [serverStats, setServerStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingError, setPendingError] = useState('');
  const loadSequence = useRef(0);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [visibleCount, setVisibleCount] = useState(20);
  const loadOrders = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const current = () => sequence === loadSequence.current;
    await Promise.allSettled([
      getMyOrders({ limit: 'all' }).then(mine => {
        if (mine.success === false) throw new Error();
        if (current()) { setOrders(mine.data || []); setError(''); }
      }).catch(() => { if (current()) setError('Không tải được đơn đang giữ và lịch sử. Vui lòng thử lại.'); }).finally(() => { if (current()) setLoading(false); }),
      (driver?.isOnline ? getAvailableOrders() : Promise.resolve({ data: [] })).then(pending => {
        if (pending.success === false) throw new Error();
        if (current()) { setAvailable(pending.data || []); setPendingError(''); }
      }).catch(() => { if (current()) setPendingError('Không tải được đơn chờ nhận.'); }),
      getDriverRevenue().then(revenue => { if (current()) setServerStats(revenue?.success ? revenue.data : null); }).catch(() => {})
    ]);
    if (current()) setLoading(false);
  }, [driver?._id, driver?.isOnline]);
  useEffect(() => {
    loadOrders();
    const events = ['refresh_data', 'online', 'driver_force_assigned', 'driver_refresh_orders_data', 'driver_new_order', 'driver_order_accepted', 'driver_order_picked_up', 'driver_order_delivering', 'driver_order_completed', 'driver_order_cancelled', 'driver_order_updated', 'driver_order_deleted_event'];
    const visible = () => { if (document.visibilityState === 'visible') loadOrders(); };
    const timer = setInterval(visible, 30000);
    document.addEventListener('visibilitychange', visible);
    events.forEach(event => window.addEventListener(event, loadOrders));
    return () => {
      loadSequence.current++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
      events.forEach(event => window.removeEventListener(event, loadOrders));
    };
  }, [loadOrders]);
  const visibleError = tab === 'pending' ? pendingError : error;
  useEffect(() => { setVisibleCount(20); }, [tab, query, status]);
  const groups = {
    all: orders,
    active: orders.filter(order => ['ACCEPTED', 'PICKED_UP', 'DELIVERING'].includes(order.status)),
    pending: available,
    history: orders.filter(order => ['COMPLETED', 'CANCELLED'].includes(order.status)),
  };
  const filtered = groups[tab].filter(order => {
    if (tab === 'history' && status !== 'all' && order.status !== status) return false;
    const text = [order.orderCode, order.customerName, order.receiverName, order.pickupAddress, order.deliveryAddress].join(' ').toLocaleLowerCase('vi-VN');
    return text.includes(query.trim().toLocaleLowerCase('vi-VN'));
  });
  return <div className="driver-redesign">
    <DriverHeader />
    <main className="driver-content">
      <div className="driver-section-heading"><h1>Đơn của tôi</h1><button className="driver-icon-button" onClick={() => { setLoading(true); loadOrders(); }} disabled={loading} aria-label="Làm mới danh sách đơn"><RefreshCw size={18} /></button></div>
      {!error && <OrderStatistics orders={orders} serverStats={serverStats} loading={loading} />}
      <div className="driver-tabs" role="tablist" aria-label="Nhóm đơn hàng">
        {[['all', 'Tất cả', ClipboardList], ['active', 'Đang giao', Bike], ['pending', 'Chờ nhận', Inbox], ['history', 'Lịch sử', History]].map(([key, label, Icon]) => <button key={key} role="tab" aria-selected={tab === key} onClick={() => setSearchParams({ tab: key }, { replace: true })}><Icon size={15} />{label} ({groups[key].length})</button>)}
      </div>
      <div className="driver-filter-row"><input aria-label="Tìm đơn hàng" placeholder="Tìm mã đơn, tên hoặc địa chỉ" value={query} onChange={e => setQuery(e.target.value)} />{tab === 'history' && <select aria-label="Lọc trạng thái lịch sử" value={status} onChange={e => setStatus(e.target.value)}><option value="all">Tất cả</option><option value="COMPLETED">Hoàn thành</option><option value="CANCELLED">Đã hủy</option></select>}</div>
      {visibleError && <div className="driver-error" role="alert">{visibleError} <button className="underline" onClick={loadOrders}>Thử lại</button></div>}
      {loading ? <div role="status" aria-label="Đang tải đơn hàng"><div className="driver-skeleton" /><div className="driver-skeleton" /></div> : !visibleError && filtered.length === 0 ? <section className="driver-card driver-empty"><span className="driver-empty-icon"><ClipboardList size={26} /></span><h2>{tab === 'pending' && !driver?.isOnline ? 'Bạn đang tạm nghỉ' : 'Chưa có đơn phù hợp'}</h2><p className="driver-help">{tab === 'pending' ? 'Bật nhận đơn để xem các đơn đang chờ.' : tab === 'active' ? 'Các đơn bạn nhận sẽ xuất hiện ở đây.' : 'Đơn đã hoàn thành hoặc đã hủy sẽ được lưu tại đây.'}</p></section> : filtered.slice(0, visibleCount).map(order => <DriverOrderSummary key={order._id} order={order} from={`/my-orders?tab=${tab}`} />)}
      {visibleCount < filtered.length && <button className="driver-secondary w-full" onClick={() => setVisibleCount(count => count + 20)}>Xem thêm ({filtered.length - visibleCount} đơn)</button>}
    </main>
    <DriverNav />
  </div>;
}
