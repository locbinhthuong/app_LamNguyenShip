import { playCustomerPing, claimCustomerAlert } from '../utils/customerAlerts';
import { useEffect } from 'react';
import { useToast } from '../context/ToastContext';
import { connectSocket, disconnectSocket, getActiveAnnouncements } from '../services/api';
import { Capacitor } from '@capacitor/core';

export const useAuthSocket = () => {
  const { showToast } = useToast();

  useEffect(() => {
    let removeVerificationListener = () => {};
    const setupSocket = () => {
      removeVerificationListener();
      const token = localStorage.getItem('customerToken') || localStorage.getItem('shopToken');
      const activeMode = localStorage.getItem('activeMode') || localStorage.getItem('customerRole') || 'CUSTOMER';
      const role = activeMode.toLowerCase();

      if (!token) {
        disconnectSocket();
        return;
      }

      const socket = connectSocket(token, role);

      if (socket) {
        const listeners=[];
        const listen=(name,handler)=>{socket.on(name,handler);listeners.push([name,handler])};
        socket.off('order_updated');
        socket.off('order_deleted_event');
        socket.off('driver_location_update');

        let canonicalNotifications = false;
        const seen = new Set();
        listen('customer_notifications_ready', () => { canonicalNotifications = true; });
        listen('disconnect', () => { canonicalNotifications = false; });
        listen('connect', () => {
          window.dispatchEvent(new Event('customer_socket_connected'));
          window.dispatchEvent(new Event('refresh_orders_data'));
        });
        listen('parcel_pricing_updated', () => window.dispatchEvent(new Event('parcel_pricing_updated')));
        listen('announcements_changed', async data => {
          window.dispatchEvent(new CustomEvent('announcements_changed', {detail:data}));
          if (!['created','updated'].includes(data.action) || !data.active || !['NEWS','PROMO','NOTIFICATION'].includes(data.type)) return;
          try { const response=await getActiveAnnouncements(); const item=response.data?.find(a=>a._id===data.id);
            if(item && claimCustomerAlert(`announcement:${data.id}:${data.revision}`)) {showToast(item.title,'info',6000); if(!document.hidden)playCustomerPing();window.dispatchEvent(new Event('customer_bell_ring'));}
          } catch (_) {}
        });
        listen('customer_order_notification', event => {
          if (!event?._id || seen.has(event._id) || !claimCustomerAlert(event._id)) return;
          seen.add(event._id);
          if (seen.size > 500) seen.delete(seen.values().next().value);
          showToast(`${event.title}: ${event.message}`, event.status === 'CANCELLED' ? 'error' : 'info', 6000);
          if(!document.hidden)playCustomerPing();
          window.dispatchEvent(new CustomEvent('customer_order_notification', { detail: event }));
          // Fetch authoritative order data; a notification is not a full order.
          window.dispatchEvent(new Event('refresh_orders_data'));
          if (event.kind === 'deleted') window.dispatchEvent(new CustomEvent('order_deleted_event', { detail: event.orderId }));
        });
        listen('order_updated', order => {
          // Legacy events still refresh screens, without duplicate toasts from
          // the customer/shop union rooms on the new backend.
          if (!canonicalNotifications) showToast(`Đơn hàng ${order.orderCode || ''} vừa được cập nhật.`, 'info', 6000);
          window.dispatchEvent(new CustomEvent('refresh_orders_data', { detail: order }));
        });
        listen('order_deleted_event', orderId => {
          window.dispatchEvent(new CustomEvent('order_deleted_event', { detail: orderId }));
        });

        listen('driver_location_update', (locData) => {
          window.dispatchEvent(new CustomEvent('driver_location_update', { detail: locData }));
        });

        // Lắng nghe realtime khi Admin xác minh tài khoản
        const handleVerificationUpdated = (data) => {
          try {
            const saved = JSON.parse(localStorage.getItem('customerData') || '{}');
            saved.verificationStatus = data.verificationStatus;
            saved.rejectReason = data.rejectReason;
            localStorage.setItem('customerData', JSON.stringify(saved));
          } catch (e) {}

          if (data.verificationStatus === 'VERIFIED') {
            showToast('🎉 Chúc mừng! Tài khoản của bạn đã được xác minh. Bạn có thể sử dụng tất cả dịch vụ ngay!', 'success', 8000);
            playCustomerPing();
          } else if (data.verificationStatus === 'REJECTED') {
            showToast(`⚠️ Yêu cầu xác minh tài khoản bị từ chối: ${data.rejectReason || ''}`, 'error', 8000);
          }

          window.dispatchEvent(new CustomEvent('user_verification_updated_event', { detail: data }));
        };
        listen('user_verification_updated', handleVerificationUpdated);
        removeVerificationListener = () => {
          for(const [name,handler] of listeners)socket.off(name,handler);
        };
      }
    };

    setupSocket();

    const handleAuthChange = () => {
      setupSocket();
    };

    window.addEventListener('auth_change', handleAuthChange);
    window.addEventListener('api_unauthorized', handleAuthChange);

    return () => {
      removeVerificationListener();
      disconnectSocket();
      window.removeEventListener('auth_change', handleAuthChange);
      window.removeEventListener('api_unauthorized', handleAuthChange);
    };
  }, [showToast]);
};
