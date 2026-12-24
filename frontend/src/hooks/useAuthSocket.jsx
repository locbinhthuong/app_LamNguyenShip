import { useEffect } from 'react';
import { useToast } from '../context/ToastContext';
import { connectSocket, disconnectSocket } from '../services/api';
import { Capacitor } from '@capacitor/core';
import { NativeAudio } from '@capacitor-community/native-audio';

// Hack AudioContext Global
let customerAudioCtx = null;
let pricePingBuffer = null;
const initCustomerAudio = async () => {
    if (Capacitor.isNativePlatform()) {
        try {
            await NativeAudio.preload({
                assetId: 'ting_ting',
                assetPath: 'thongbaogiatienkhachhang.mp3',
                audioChannelNum: 1,
                isUrl: false
            });
        } catch(e) {
            console.log('NativeAudio preload error:', e);
        }
    } else {
        try {
            if (!customerAudioCtx) {
                const AudioContext = window.AudioContext || window.webkitAudioContext;
                if (!AudioContext) return;
                customerAudioCtx = new AudioContext();
                
                fetch('/thongbaogiatienkhachhang.mp3').then(res => res.arrayBuffer()).then(arr => customerAudioCtx.decodeAudioData(arr)).then(buf => pricePingBuffer = buf);
            }
            if (customerAudioCtx.state === 'suspended') customerAudioCtx.resume();
        } catch(e){}
    }
};

if (!Capacitor.isNativePlatform()) {
    window.addEventListener('click', initCustomerAudio, { once: true });
    window.addEventListener('touchstart', initCustomerAudio, { once: true });
} else {
    initCustomerAudio();
}

const playCustomerPing = () => {
    try {
        if (typeof navigator !== 'undefined' && navigator.vibrate && navigator.userActivation?.hasBeenActive) {
            navigator.vibrate([200, 100, 200]); // Rung máy (Mobile) hỗ trợ fallback cho loa
        }
        
        if (Capacitor.isNativePlatform()) {
            NativeAudio.play({ assetId: 'ting_ting' }).catch(e => console.log('NativeAudio play blocked:', e));
        } else {
            if (customerAudioCtx && pricePingBuffer) {
                if (customerAudioCtx.state === 'suspended') customerAudioCtx.resume();
                const source = customerAudioCtx.createBufferSource();
                source.buffer = pricePingBuffer;
                source.connect(customerAudioCtx.destination);
                source.start(0);
            } else {
                // Chuông Fallback
                new Audio('/thongbaogiatienkhachhang.mp3').play().catch(e => console.log('Autoplay blocked'));
            }
        }
    } catch(err) {}
};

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
        socket.off('order_updated');
        socket.off('order_deleted_event');
        socket.off('driver_location_update');

        let canonicalNotifications = false;
        const seen = new Set();
        socket.on('customer_notifications_ready', () => { canonicalNotifications = true; });
        socket.on('disconnect', () => { canonicalNotifications = false; });
        socket.on('connect', () => {
          window.dispatchEvent(new Event('customer_socket_connected'));
          window.dispatchEvent(new Event('refresh_orders_data'));
        });
        socket.on('announcements_changed', data => window.dispatchEvent(new CustomEvent('announcements_changed', { detail: data })));
        socket.on('customer_order_notification', event => {
          if (!event?._id || seen.has(event._id)) return;
          seen.add(event._id);
          if (seen.size > 500) seen.delete(seen.values().next().value);
          showToast(`${event.title}: ${event.message}`, event.status === 'CANCELLED' ? 'error' : 'info', 6000);
          playCustomerPing();
          window.dispatchEvent(new CustomEvent('customer_order_notification', { detail: event }));
          // Fetch authoritative order data; a notification is not a full order.
          window.dispatchEvent(new Event('refresh_orders_data'));
          if (event.kind === 'deleted') window.dispatchEvent(new CustomEvent('order_deleted_event', { detail: event.orderId }));
        });
        socket.on('order_updated', order => {
          // Legacy events still refresh screens, without duplicate toasts from
          // the customer/shop union rooms on the new backend.
          if (!canonicalNotifications) showToast(`Đơn hàng ${order.orderCode || ''} vừa được cập nhật.`, 'info', 6000);
          window.dispatchEvent(new CustomEvent('refresh_orders_data', { detail: order }));
        });
        socket.on('order_deleted_event', orderId => {
          window.dispatchEvent(new CustomEvent('order_deleted_event', { detail: orderId }));
        });

        socket.on('driver_location_update', (locData) => {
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
        socket.on('user_verification_updated', handleVerificationUpdated);
        removeVerificationListener = () => {
          socket.off('user_verification_updated', handleVerificationUpdated);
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
