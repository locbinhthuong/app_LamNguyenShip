import { useEffect, useState } from 'react';
import { api } from '../services/api';

export default function useMyVouchers() {
  const [data, setData] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    let active = true, request = 0;
    const load = async () => {
      const sequence = ++request;
      try {
        const response = await api.get('/vouchers/mine');
        if(active && sequence===request){setData(response.data.data);setError('');}
      } catch (_) { if(active && sequence===request){setData(null);setError('Chưa tải được điểm và ưu đãi. Vui lòng thử lại sau.');} }
    };
    const visible = () => { if(!document.hidden)load(); };
    const events = ['customer_order_notification','customer_socket_connected','focus','online','announcements_changed','vouchers_changed','refresh_data'];
    load(); const timer = setInterval(visible, 30000);
    events.forEach(event => window.addEventListener(event, load));
    document.addEventListener('visibilitychange', visible);
    return () => { active=false; clearInterval(timer); events.forEach(event=>window.removeEventListener(event,load)); document.removeEventListener('visibilitychange',visible); };
  }, []);
  return { data, error };
}
