import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bell, PackageCheck, Gift, ChevronRight, Megaphone } from 'lucide-react';
import { getOrderNotifications, getMyOrders, getFullImageUrl, api } from '../../services/api';
import useAnnouncements from '../../hooks/useAnnouncements';
import useMyVouchers from '../../hooks/useMyVouchers';
import VoucherCards from '../../components/VoucherCards';
import '../../components/membership-benefits.css';

const date = value => new Date(value).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const merge = (previous, incoming) => [...new Map([...previous, ...incoming].map(item => [item._id, item])).values()]
  .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || b._id.localeCompare(a._id));
const statusText = { WAITING_SHOP: 'Chờ cửa hàng xác nhận', DRAFT: 'Chờ báo giá', PENDING: 'Đang tìm tài xế', ACCEPTED: 'Tài xế đã nhận đơn', PICKED_UP: 'Tài xế đã lấy hàng', DELIVERING: 'Đang giao hàng', COMPLETED: 'Đã hoàn thành', CANCELLED: 'Đã hủy' };

function Bulletin({ item, vouchers = [] }) {
  const content = item.content || '';
  return <article className="bulletin-card" data-announcement-id={item._id}>
    {item.imageUrl && !item.videoUrl && <img src={getFullImageUrl(item.imageUrl)} alt={item.title || 'Bảng tin AloShipp'} loading="lazy" />}
    {item.videoUrl && <video src={getFullImageUrl(item.videoUrl)} controls playsInline muted preload="metadata" className="w-full max-h-60 bg-black" />}
    <div className="bulletin-copy">
      <span className="bulletin-kind">{item.type === 'PROMO' ? 'KHUYẾN MÃI' : item.type === 'NEWS' ? 'TIN TỨC' : 'TỪ ALOSHIPP'}</span>
      <h3>{item.title}</h3>
      {content.length > 240 ? <><p>{content.slice(0, 240)}…</p><details><summary>Đọc đầy đủ</summary><p>{content}</p></details></> : <p>{content}</p>}
      {item.type==='PROMO' && <VoucherCards vouchers={vouchers.filter(v=>(item.voucherCodes||[]).includes(v.code))} />}
      <time dateTime={item.createdAt}>{date(item.createdAt)}</time>
    </div>
  </article>;
}

export default function CustomerNotifications() {
  const navigate = useNavigate();
  const {data:benefits,error:voucherError}=useMyVouchers();
  const [searchParams] = useSearchParams();
  const [events, setEvents] = useState([]);
  const [snapshots, setSnapshots] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const { items, error: announcementError, loading: announcementsLoading } = useAnnouncements();
  const activeMode = localStorage.getItem('activeMode') || localStorage.getItem('customerRole') || 'CUSTOMER';
  useEffect(()=>{const id=searchParams.get('announcement');if(id&&/^[a-zA-Z0-9_-]+$/.test(id)){const timer=setTimeout(()=>document.querySelector(`[data-announcement-id="${id}"]`)?.scrollIntoView({block:'center'}),100);return()=>clearTimeout(timer)}},[items,searchParams]);
  const bulletins = items.filter(item => ['PROMO', 'NEWS'].includes(item.type));
  const notices = items.filter(item => item.type === 'NOTIFICATION' || !item.type);

  useEffect(() => {
    let active = true, request = 0;
    const refresh = async () => {
      const sequence = ++request;
      try {
        const response = await getOrderNotifications();
        if (!response.success || !Array.isArray(response.data)) throw new Error('invalid response');
        if (!active || sequence !== request) return;
        setEvents(previous => merge(previous, response.data)); setCursor(response.nextCursor); setError('');
        if (!response.data.length) {
          // Existing orders are current snapshots, not invented event history.
          const results = await Promise.allSettled([getMyOrders(), ...(activeMode === 'SHOP' ? [api.get('/merchant/orders').then(res => res.data)] : [])]);
          if (!active || sequence !== request) return;
          const orders = results.flatMap(result => result.status === 'fulfilled' && Array.isArray(result.value?.data) ? result.value.data : []);
          setSnapshots([...new Map(orders.map(order => [order._id, order])).values()].sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)).slice(0, 20));
        } else setSnapshots([]);
      } catch (_) { if (active && sequence === request) setError('Chưa tải được thông báo đơn hàng. Đang thử kết nối lại.'); }
      finally { if (active && sequence === request) setLoading(false); }
    };
    const incoming = e => {
      if (!e.detail?._id) return;
      setEvents(previous => merge(previous, [e.detail]));
      setSnapshots(previous => previous.filter(order => order._id !== e.detail.orderId));
    };
    const visible = () => { if (!document.hidden) refresh(); };
    refresh();
    const timer = setInterval(visible, 30000);
    window.addEventListener('customer_order_notification', incoming);
    for (const name of ['customer_socket_connected', 'online']) window.addEventListener(name, refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      active = false; clearInterval(timer);
      window.removeEventListener('customer_order_notification', incoming);
      for (const name of ['customer_socket_connected', 'online']) window.removeEventListener(name, refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [activeMode]);

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const response = await getOrderNotifications(cursor);
      if (!response.success || !Array.isArray(response.data)) throw new Error('invalid response');
      setEvents(previous => merge(previous, response.data)); setCursor(response.nextCursor); setError('');
    } catch (_) { setError('Chưa tải được thông báo cũ. Bạn có thể thử lại.'); }
    finally { setLoadingMore(false); }
  };
  const openOrder = id => navigate(`${activeMode === 'SHOP' ? '/shop' : '/customer'}/order/${id}`);

  return <div className="notification-page ui-page">
    <header className="ui-page-header flex items-center gap-2"><Bell size={20} /><h1 className="font-bold">Thông báo</h1></header>
    <div className="notification-sections">
      <section className="notification-section" aria-labelledby="order-notification-heading">
        <div className="notification-section-header"><PackageCheck size={23} /><div><h2 id="order-notification-heading">Đơn hàng của bạn</h2><p>Theo dõi từng bước giao nhận</p></div></div>
        {error && <p className="notification-error" role="status">{error}</p>}
        {loading && <p className="notification-empty" role="status">Đang tải thông báo…</p>}
        {!loading && !error && !events.length && !snapshots.length && <p className="notification-empty">Chưa có thông báo đơn hàng. Các cập nhật giao nhận sẽ xuất hiện tại đây.</p>}
        <div className="order-notification-list" aria-label="Lịch sử cập nhật đơn hàng" tabIndex={0}>
          {events.map(event => <button type="button" className="order-notification" key={event._id} data-notification-id={event._id}
            disabled={event.kind === 'deleted'} onClick={() => openOrder(event.orderId)}>
            <PackageCheck size={18} /><span><strong>{event.title}</strong><p>{event.message}</p><time dateTime={event.createdAt}>{date(event.createdAt)}</time></span>
            {event.kind !== 'deleted' && <ChevronRight size={16} />}
          </button>)}
          {snapshots.map(order => <button type="button" className="order-notification" key={order._id} onClick={() => openOrder(order._id)}>
            <PackageCheck size={18} /><span><strong>Đơn #{order.orderCode || order._id.slice(-8).toUpperCase()}</strong><p>{statusText[order.status] || 'Thông tin đơn hàng'}</p><small>Trạng thái hiện tại · {date(order.updatedAt || order.createdAt)}</small></span><ChevronRight size={16} />
          </button>)}
          {cursor && <button type="button" className="notification-more" disabled={loadingMore} onClick={loadMore}>{loadingMore ? 'Đang tải…' : 'Xem thông báo trước'}</button>}
        </div>
      </section>
      <section className="notification-section" aria-labelledby="bulletin-heading">
        <div className="notification-section-header"><Gift size={23} /><div><h2 id="bulletin-heading">Tin tức & khuyến mãi</h2><p>Những cập nhật mới trong 3 ngày qua</p></div></div>
        {announcementError && <p className="notification-error" role="status">{announcementError}</p>}
        {announcementsLoading && <p className="notification-empty">Đang tải bảng tin…</p>}
        {!announcementsLoading && !announcementError && !bulletins.length && <p className="notification-empty">Chưa có tin mới. AloShipp sẽ cập nhật ưu đãi tại đây.</p>}
        {voucherError && bulletins.some(item=>item.voucherCodes?.length>0) && <p role="status" className="notification-error">{voucherError}</p>}
        {bulletins.map(item => <Bulletin key={item._id} item={item} vouchers={benefits?.vouchers||[]} />)}
      </section>
      {notices.length > 0 && <section className="notification-section" aria-labelledby="system-heading"><div className="notification-section-header"><Megaphone size={22} /><h2 id="system-heading">Thông tin từ AloShipp</h2></div>{notices.map(item => <Bulletin key={item._id} item={item} />)}</section>}
    </div>
  </div>;
}
