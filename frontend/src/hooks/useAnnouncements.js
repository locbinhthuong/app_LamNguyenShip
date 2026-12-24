import { useEffect, useState } from 'react';
import { getActiveAnnouncements } from '../services/api';

export const announcementExpiry = item => ['NEWS', 'PROMO'].includes(item.type)
  ? new Date(item.createdAt).getTime() + 72 * 60 * 60 * 1000 : Infinity;

export default function useAnnouncements() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let active = true, request = 0;
    const refresh = async () => {
      const sequence = ++request;
      try {
        const response = await getActiveAnnouncements();
        if (!response.success || !Array.isArray(response.data)) throw new Error('invalid response');
        if (active && sequence === request) { setItems(response.data); setError(''); }
      } catch (_) { if (active && sequence === request) setError('Chưa tải được bảng tin. Đang thử kết nối lại.'); }
      finally { if (active && sequence === request) { setLoading(false); setNow(Date.now()); } }
    };
    const visible = () => { if (!document.hidden) refresh(); };
    refresh();
    const timer = setInterval(visible, 30000);
    for (const name of ['announcements_changed', 'customer_socket_connected', 'online', 'refresh_data']) window.addEventListener(name, refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      active = false; clearInterval(timer);
      for (const name of ['announcements_changed', 'customer_socket_connected', 'online', 'refresh_data']) window.removeEventListener(name, refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  useEffect(() => {
    const next = Math.min(...items.map(announcementExpiry).filter(time => time > now));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(next - Date.now() + 10, 2147483647)));
    return () => clearTimeout(timer);
  }, [items, now]);
  return { items: items.filter(item => item.isActive !== false && announcementExpiry(item) > now), error, loading };
}
