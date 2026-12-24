import { useEffect, useState } from 'react';
import { getOrderNotifications, getActiveAnnouncements } from '../services/api';
import { announcementExpiry } from './useAnnouncements';

export function markNotificationsSeen() {
  try { const id=JSON.parse(localStorage.getItem('customerData')||'{}')._id;if(id)localStorage.setItem(`aloshipp-notifications-seen:${id}`,String(Date.now())); }catch{}
  window.dispatchEvent(new Event('customer_notifications_seen'));
}

export default function useNotificationBadge(pathname) {
  const [unread, setUnread] = useState(false);
  useEffect(() => {
    if (!localStorage.getItem('customerToken')) { setUnread(false); return; }
    let user;
    try { user = JSON.parse(localStorage.getItem('customerData') || '{}')._id; } catch (_) { return; }
    if (!user) return;
    const key = `aloshipp-notifications-seen:${user}`;
    const viewing = pathname.endsWith('/notifications');
    let active = true;
    const markSeen = () => {
      try { localStorage.setItem(key, String(Date.now())); } catch (_) { /* Private storage can be unavailable. */ }
      setUnread(false);
    };
    const refresh = async () => {
      if (viewing) { markSeen(); return; }
      const results = await Promise.allSettled([getOrderNotifications(), getActiveAnnouncements()]);
      if (!active) return;
      const seen = Number(localStorage.getItem(key) || 0);
      const order = results[0].status === 'fulfilled' ? results[0].value?.data?.[0] : null;
      const announcements = results[1].status === 'fulfilled' && Array.isArray(results[1].value?.data) ? results[1].value.data : [];
      const hasNew = new Date(order?.createdAt || 0).getTime() > seen || announcements.some(item =>
        ['PROMO', 'NEWS', 'NOTIFICATION'].includes(item.type) && item.isActive !== false && announcementExpiry(item) > Date.now() && new Date(item.updatedAt || item.createdAt).getTime() > seen);
      if (results.every(result => result.status === 'fulfilled') || hasNew) setUnread(hasNew);
    };
    const incoming = () => viewing ? markSeen() : setUnread(true);
    const clear = () => setUnread(false);
    window.addEventListener('customer_notifications_seen',clear);
    refresh();
    window.addEventListener('customer_order_notification', incoming);
    for (const name of ['announcements_changed', 'customer_socket_connected', 'online']) window.addEventListener(name, refresh);
    return () => {
      active = false;
      window.removeEventListener('customer_notifications_seen',clear);
      window.removeEventListener('customer_order_notification', incoming);
      for (const name of ['announcements_changed', 'customer_socket_connected', 'online']) window.removeEventListener(name, refresh);
    };
  }, [pathname]);
  return unread;
}
