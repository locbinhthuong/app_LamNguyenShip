import {useEffect,useRef,useState} from 'react';
import {Bell,X} from 'lucide-react';
import {useLocation,useNavigate} from 'react-router-dom';
import useNotificationBadge,{markNotificationsSeen} from '../hooks/useNotificationBadge';
import useAnnouncements from '../hooks/useAnnouncements';
import {getOrderNotifications} from '../services/api';
import {enableCustomerPush} from '../hooks/useCustomerPush';
export default function NotificationBell({shop}){
 const {pathname}=useLocation(),navigate=useNavigate(),unread=useNotificationBadge(pathname),root=useRef(null);
 const [open,setOpen]=useState(false),[events,setEvents]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[ring,setRing]=useState(false),[pushMessage,setPushMessage]=useState(''),[enabling,setEnabling]=useState(false);
 const {items,error:announcementError}=useAnnouncements();const prefix=shop?'/shop':'/customer';
 useEffect(()=>{let timer;const incoming=()=>{setRing(true);clearTimeout(timer);timer=setTimeout(()=>setRing(false),1100)};for(const e of ['customer_order_notification','customer_bell_ring'])window.addEventListener(e,incoming);return()=>{clearTimeout(timer);for(const e of ['customer_order_notification','customer_bell_ring'])window.removeEventListener(e,incoming)}},[]);
 useEffect(()=>{if(!open)return;let active=true;const refresh=async()=>{setLoading(true);try{const res=await getOrderNotifications();if(active){setEvents(res.data||[]);setError('');if(!announcementError)markNotificationsSeen()}}catch{if(active)setError('Chưa tải được thông báo. Mở tab Thông báo để thử lại.')}finally{if(active)setLoading(false)}};refresh();const click=e=>{if(!root.current?.contains(e.target))setOpen(false)},key=e=>{if(e.key==='Escape'){setOpen(false);root.current?.querySelector('button')?.focus()}};document.addEventListener('pointerdown',click);document.addEventListener('keydown',key);window.addEventListener('customer_order_notification',refresh);return()=>{active=false;document.removeEventListener('pointerdown',click);document.removeEventListener('keydown',key);window.removeEventListener('customer_order_notification',refresh)}},[open,announcementError]);
 const enable=async()=>{setEnabling(true);try{setPushMessage(await enableCustomerPush(true)?'Đã bật thông báo trên thiết bị này.':'Chưa bật được. Kiểm tra quyền thông báo của app/trình duyệt.')}catch{setPushMessage('Chưa đăng ký được thông báo. Vui lòng thử lại.')}finally{setEnabling(false)}};
 const go=path=>{setOpen(false);navigate(path)};
 return <div className="customer-bell-wrap" ref={root}>
  <button type="button" className={`customer-bell ${ring?'is-ringing':''}`} aria-label={unread?'Thông báo, có tin mới':'Mở thông báo'} aria-expanded={open} aria-controls="customer-mini-feed" onClick={()=>localStorage.getItem('customerToken')?setOpen(v=>!v):navigate('/login')}><Bell size={22}/>{unread&&<i className="notification-dot"/>}</button>
  {open&&<section id="customer-mini-feed" className="customer-mini-feed" aria-label="Thông báo nhanh">
   <div className="flex justify-between items-center"><strong>Thông báo</strong><button type="button" aria-label="Đóng thông báo" onClick={()=>setOpen(false)} className="p-3"><X size={18}/></button></div>
   {loading&&<p role="status">Đang tải…</p>}{error&&<p role="alert">{error}</p>}
   <h3>Đơn hàng</h3>{events.slice(0,4).map(e=><button key={e._id} type="button" className="mini-notification" disabled={e.kind==='deleted'} onClick={()=>go(`${prefix}/order/${e.orderId}`)}><strong>{e.title}</strong><span>{e.message}</span></button>)}{!loading&&!events.length&&!error&&<p>Chưa có cập nhật đơn.</p>}
   <h3>Tin tức & khuyến mãi</h3>{items.filter(a=>['NEWS','PROMO','NOTIFICATION'].includes(a.type)).slice(0,3).map(a=><button type="button" className="mini-notification" key={a._id} onClick={()=>go(`${prefix}/notifications?announcement=${a._id}`)}>{a.title}</button>)}
   <button type="button" className="mini-feed-link" onClick={()=>go(`${prefix}/notifications`)}>Xem tất cả thông báo</button>
   <button type="button" disabled={enabling} className="mini-feed-link" onClick={enable}>{enabling?'Đang bật…':'Bật thông báo trên thiết bị'}</button>{pushMessage&&<p role="status">{pushMessage}</p>}
  </section>}
 </div>
}
