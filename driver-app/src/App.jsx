import { Routes, Route, Navigate, useNavigate, useLocation, useNavigationType } from 'react-router-dom';
import { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './context/AuthContext';
import Login from './pages/Login';
import Register from './pages/Register';
import Home from './pages/Home';
import OrderDetail from './pages/OrderDetail';
import MyOrders from './pages/MyOrders';
import Earnings from './pages/Earnings';
import Profile from './pages/Profile';
import PrivacyPolicy from './pages/PrivacyPolicy';
import AlertModal from './components/AlertModal';
import { AnimatePresence } from 'framer-motion';
import AnimatedPage from './components/AnimatedPage';
import api, { getAppVersionConfig } from './services/api';
import { requestFirebaseToken, setupForegroundListener } from './utils/firebase';
import ForceUpdateModal from './components/ForceUpdateModal';
import NearestOrderPopup from './components/NearestOrderPopup';
import IdleWarningModal from './components/IdleWarningModal';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { NativeAudio } from '@capacitor-community/native-audio';
import { Haptics } from '@capacitor/haptics';
import { GpsProvider } from './context/GpsContext';

const SOCKET_URL = import.meta.env.VITE_API_URL || 'https://api.aloshipp.com';

class SilentWebAudioPlayer {
  constructor(url) {
    this.url = url;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.buffer = null;
    this.source = null;
    this.paused = true;
    this.muted = false;
    this.currentTime = 0;

    fetch(url)
      .then(res => res.arrayBuffer())
      .then(buf => this.ctx.decodeAudioData(buf))
      .then(decoded => { this.buffer = decoded; })
      .catch(e => console.error('SilentWebAudioPlayer decode error', e));
  }

  async play() {
    if (!this.buffer) return;
    if (!this.paused) return;
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.source = this.ctx.createBufferSource();
    this.source.buffer = this.buffer;
    this.source.loop = true;
    
    const gainNode = this.ctx.createGain();
    gainNode.gain.value = this.muted ? 0 : 1;
    
    this.source.connect(gainNode);
    gainNode.connect(this.ctx.destination);
    
    this.source.start(0);
    this.paused = false;
  }

  pause() {
    if (this.source && !this.paused) {
      try { this.source.stop(); } catch(e) {}
      this.source.disconnect();
      this.source = null;
    }
    this.paused = true;
  }
}
const compareVersions = (v1, v2) => {
  if (!v1 || !v2) return 0;
  const p1 = v1.split('.').map(Number);
  const p2 = v2.split('.').map(Number);
  for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
    const n1 = p1[i] || 0;
    const n2 = p2[i] || 0;
    if (n1 > n2) return 1;
    if (n1 < n2) return -1;
  }
  return 0;
};

const PrivateRoute = ({ children }) => {
  const { driver, loading } = useAuth();
  if (loading) return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
  return driver ? children : <Navigate to="/login" />;
};

function AppContent() {
  const { driver, logout, loadProfile } = useAuth();
  const socketRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const navType = useNavigationType();
  const direction = location.state?.direction || (navType === 'POP' ? -1 : 1);
  const [logoutAlert, setLogoutAlert] = useState(null);
  const [pushMessage, setPushMessage] = useState(null);
  const appStartTimeRef = useRef(Date.now());
  const lastPushTapTimeRef = useRef(0);
  
  const [forceUpdateConfig, setForceUpdateConfig] = useState(null);

  // Audio Alarm Global Array
  const fallbackAudioRef = useRef(null);
  const warningAudioRef = useRef(null);
  const intervalRef = useRef(null);
  const warningIntervalRef = useRef(null);
  const lastResumeTimeRef = useRef(0);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        lastResumeTimeRef.current = Date.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const driverRef = useRef(driver);
  useEffect(() => {
    driverRef.current = driver;
  }, [driver]);

  const navigateRef = useRef(navigate);
  const locationRef = useRef(location);
  useEffect(() => {
    navigateRef.current = navigate;
    locationRef.current = location;
  }, [navigate, location]);

  // Ép Trình duyệt nhả quyền phát Âm thanh (Vượt qua chính sách cấm AutoPlay) và Tắt Splash Screen
  useEffect(() => {
    // Ẩn Splash Screen
    const splashScreen = document.getElementById('splash-screen');
    if (splashScreen) {
      const timeElapsed = performance.now();
      const remainingTime = Math.max(0, 1500 - timeElapsed);
      setTimeout(() => {
        splashScreen.classList.add('fade-out');
        setTimeout(() => splashScreen.remove(), 400);
      }, remainingTime);
    }

    const initAudio = async () => {
      if (!fallbackAudioRef.current) {
        try {
          fallbackAudioRef.current = new SilentWebAudioPlayer('chuong.mp3');
        } catch (e) {
          console.error("Audio init error:", e);
        }
      }

      if (!warningAudioRef.current) {
        try {
          warningAudioRef.current = new SilentWebAudioPlayer('chuong_canhbao.mp3');
        } catch (e) {
          console.error("Warning Audio init error:", e);
        }
      }

      if (!window.html5Audio) {
          window.html5Audio = new Audio('chuong.mp3');
          window.html5Audio.loop = true;
      }

      if (!window.warningHtml5Audio) {
          window.warningHtml5Audio = new Audio('chuong_canhbao.mp3');
          window.warningHtml5Audio.loop = true;
      }

      if (Capacitor.isNativePlatform()) {
        try {
          await NativeAudio.preload({
              assetId: 'chuong_alarm',
              assetPath: Capacitor.getPlatform() === 'ios' ? 'chuong.mp3' : 'public/chuong.mp3',
              audioChannelNum: 1,
              isUrl: false
          });
        } catch (e) {
          console.error("NativeAudio preload error:", e);
        }
        try {
          await NativeAudio.preload({
              assetId: 'chuong_canhbao',
              assetPath: Capacitor.getPlatform() === 'ios' ? 'chuong_canhbao.mp3' : 'public/chuong_canhbao.mp3',
              audioChannelNum: 1,
              isUrl: false
          });
        } catch (e) {
          console.error("NativeAudio warning preload error:", e);
        }
      }
    };
    
    initAudio();
    
    const unlockAudio = () => {
      if (fallbackAudioRef.current && fallbackAudioRef.current.paused) {
          fallbackAudioRef.current.muted = true; // Tắt tiếng để không bị ré lên khi chạm
          fallbackAudioRef.current.play().then(() => {
              fallbackAudioRef.current.pause();
              fallbackAudioRef.current.currentTime = 0;
              fallbackAudioRef.current.muted = false; // Trả lại tiếng bình thường
          }).catch(e => {});
      }

      if (warningAudioRef.current && warningAudioRef.current.paused) {
          warningAudioRef.current.muted = true;
          warningAudioRef.current.play().then(() => {
              warningAudioRef.current.pause();
              warningAudioRef.current.currentTime = 0;
              warningAudioRef.current.muted = false;
          }).catch(e => {});
      }
      
      if (window.html5Audio) {
          window.html5Audio.muted = true;
          window.html5Audio.play().then(() => {
              window.html5Audio.pause();
              window.html5Audio.currentTime = 0;
              window.html5Audio.muted = false;
          }).catch(e => {});
      }

      if (window.warningHtml5Audio) {
          window.warningHtml5Audio.muted = true;
          window.warningHtml5Audio.play().then(() => {
              window.warningHtml5Audio.pause();
              window.warningHtml5Audio.currentTime = 0;
              window.warningHtml5Audio.muted = false;
          }).catch(e => {});
      }

      document.removeEventListener('touchstart', unlockAudio);
      document.removeEventListener('click', unlockAudio);
    };

    if (Capacitor.getPlatform() !== 'ios') {
      document.addEventListener('touchstart', unlockAudio, { passive: true });
      document.addEventListener('click', unlockAudio, { passive: true });
    }
    
    return () => {
      document.removeEventListener('touchstart', unlockAudio);
      document.removeEventListener('click', unlockAudio);
    };
  }, []);

  // Force Update Check
  useEffect(() => {
    const checkAppVersion = async () => {
      try {
        const res = await getAppVersionConfig();
        if (res && res.success && res.data && res.data.value && res.data.value.driverApp) {
          const config = res.data.value.driverApp;
          if (Capacitor.isNativePlatform()) {
            const info = await CapacitorApp.getInfo();
            if (compareVersions(info.version, config.minVersion) < 0) {
              setForceUpdateConfig(config);
            }
          }
        }
      } catch (err) {
        console.error("Lỗi khi kiểm tra phiên bản app:", err);
      }
    };
    checkAppVersion();
  }, []);

  const stopAlarm = useCallback(() => {
    if (intervalRef.current) {
      clearTimeout(intervalRef.current);
      intervalRef.current = null;
    }
    if (Capacitor.isNativePlatform()) {
      NativeAudio.stop({ assetId: 'chuong_alarm' }).catch(e => {});
    }
    if (fallbackAudioRef.current) {
      try { 
        fallbackAudioRef.current.pause(); 
        fallbackAudioRef.current.currentTime = 0; 
      } catch(e){}
    }
    if (window.html5Audio) {
      try {
        window.html5Audio.pause();
        window.html5Audio.currentTime = 0;
      } catch(e){}
    }
  }, []);

  const stopWarningAlarm = useCallback(() => {
    if (warningIntervalRef.current) {
      clearTimeout(warningIntervalRef.current);
      warningIntervalRef.current = null;
    }
    if (Capacitor.isNativePlatform()) {
      NativeAudio.stop({ assetId: 'chuong_canhbao' }).catch(e => {});
    }
    if (warningAudioRef.current) {
      try {
        warningAudioRef.current.pause();
        warningAudioRef.current.currentTime = 0;
      } catch(e){}
    }
    if (window.warningHtml5Audio) {
      try {
        window.warningHtml5Audio.pause();
        window.warningHtml5Audio.currentTime = 0;
      } catch(e){}
    }
  }, []);

  const startWarningAlarm = useCallback(() => {
    if (warningIntervalRef.current) return;
    stopWarningAlarm();

    warningIntervalRef.current = setTimeout(() => {
      stopWarningAlarm();
    }, 45000);

    const playWarning = async () => {
      if (Capacitor.isNativePlatform()) {
        Haptics.vibrate({ duration: 1000 }).catch(e => {});
        if (Capacitor.getPlatform() === 'ios') {
          NativeAudio.loop({ assetId: 'chuong_canhbao' }).catch(e => {
            console.error('NativeAudio warning play blocked, falling back to WebAudio:', e);
            if (warningAudioRef.current) {
              warningAudioRef.current.play().catch(console.error);
            }
          });
        } else {
          if (warningAudioRef.current) {
            warningAudioRef.current.play().catch(console.error);
          }
          if (window.warningHtml5Audio) {
            window.warningHtml5Audio.play().catch(e => console.log('Warning HTML5 audio play failed', e));
          }
        }
      } else {
        if (warningAudioRef.current) {
          warningAudioRef.current.play().catch(console.error);
        }
        if (window.warningHtml5Audio) {
          window.warningHtml5Audio.play().catch(e => console.log('Warning HTML5 audio play failed', e));
        }
      }
    };

    playWarning();
  }, [stopWarningAlarm]);

  const startAlarm = useCallback(() => {
    if (intervalRef.current) return; // Nếu đang kêu rồi thì bỏ qua để chống nhiễu (double-call)
    if (Date.now() - lastPushTapTimeRef.current < 5000) {
        console.log("Bỏ qua startAlarm vì user vừa bấm Push Notification");
        return;
    }
    stopAlarm();

    // Set timeout ngay lập tức để block các lệnh gọi đồng thời khác
    intervalRef.current = setTimeout(() => { stopAlarm(); }, 30000);

    const playAudio = async () => {
        if (document.visibilityState === 'visible') {
            if (Capacitor.isNativePlatform()) {
                Haptics.vibrate({ duration: 1000 }).catch(e => {});
                if (Capacitor.getPlatform() === 'ios') {
                    NativeAudio.loop({ assetId: 'chuong_alarm' }).catch(e => {
                        console.error('NativeAudio play blocked, falling back to HTML5:', e);
                        if (fallbackAudioRef.current) {
                            fallbackAudioRef.current.play().catch(console.error);
                        }
                    });
                } else {
                    // Android: Bypass NativeAudio (SoundPool) which fails silently on large MP3 files.
                    // WebView is already configured in MainActivity to allow media playback without gesture.
                    if (fallbackAudioRef.current) {
                        fallbackAudioRef.current.play().catch(console.error);
                    }
                    if (window.html5Audio) {
                        window.html5Audio.play().catch(e => console.log('HTML5 audio play failed', e));
                    }
                }
            } else {
                if (fallbackAudioRef.current) {
                    fallbackAudioRef.current.play().catch(console.error);
                }
                if (window.html5Audio) {
                    window.html5Audio.play().catch(e => console.log('HTML5 audio play failed', e));
                }
            }
        }
    };
    
    playAudio();
  }, [stopAlarm]);

  useEffect(() => {
    let lastOrderIds = new Map();
    
    const handleStopEvent = (e) => {
      stopAlarm();
      stopWarningAlarm();
      setPushMessage(null);
      // Xóa orderId khỏi lịch sử để nếu Admin phát lại ngay lập tức thì vẫn kêu chuông
      const orderId = e?.detail?._id || e?.detail?.id;
      if (orderId && lastOrderIds.has(orderId)) {
        lastOrderIds.delete(orderId);
      }
    };
    window.addEventListener('stop_alarm_event', handleStopEvent);
    window.addEventListener('stop_warning_alarm_event', stopWarningAlarm);
    window.addEventListener('play_warning_alarm_event', startWarningAlarm);
    window.addEventListener('driver_idle_warning_event', startWarningAlarm);
    
    const handleNewOrderEvent = (e) => {
       if (!driverRef.current?.isOnline) return;

       const order = e.detail;
       if (order && order._id) {
           // Ngăn hú đúp khi FCM và Socket cùng báo về 1 đơn
           // Đã bỏ delay ở Backend nên Socket và FCM sẽ nổ cách nhau chỉ vài mili-giây, giảm xuống 1.5s là an toàn
           if (lastOrderIds.has(order._id)) {
               const lastTime = lastOrderIds.get(order._id);
               if (Date.now() - lastTime < 1500) return;
           }
           lastOrderIds.set(order._id, Date.now());
           
           if (lastOrderIds.size > 20) {
               const firstKey = lastOrderIds.keys().next().value;
               lastOrderIds.delete(firstKey);
           }

           setPushMessage({ 
               title: '🔥 TING TING', 
               message: order.isDummy ? 'Có Đơn Hàng Mới Cho Bạn!' : (order.pickupAddress ? `Điểm đón: ${order.pickupAddress}` : 'Có Đơn Hàng Mới Cho Bạn!')
           });
       }

       // Luôn kích hoạt báo động không cần quan tâm đang ẩn hay mở
       startAlarm();
    };
      window.addEventListener('driver_new_order', handleNewOrderEvent);
      window.addEventListener('driver_order_accepted', handleStopEvent);
      window.addEventListener('driver_order_picked_up', handleStopEvent);
      window.addEventListener('driver_order_completed', handleStopEvent);
      window.addEventListener('driver_order_cancelled', handleStopEvent);
      window.addEventListener('driver_order_deleted_event', handleStopEvent);

    const handleForceAssign = (e) => {
        const order = e.detail;
        if (order) {
            if (lastOrderIds.has(order._id)) {
                if (Date.now() - lastOrderIds.get(order._id) < 1500) return;
            }
            lastOrderIds.set(order._id, Date.now());

            setPushMessage({ 
                title: '⚡ TỔNG ĐÀI GÁN ĐƠN ĐẶC BIỆT', 
                message: order.pickupAddress ? `Nơi lấy/đón: ${order.pickupAddress}` : 'Nhiệm vụ mới Mở app ngay!'
            });
        }
        if (document.visibilityState === 'visible') {
            startAlarm(); // Còi rú ngay lập tức
        }
    };
    window.addEventListener('driver_force_assigned', handleForceAssign);

    const handleNearestAssign = (e) => {
        const order = e.detail;
        if (order) {
            if (lastOrderIds.has(order._id)) {
                if (Date.now() - lastOrderIds.get(order._id) < 1500) return;
            }
            lastOrderIds.set(order._id, Date.now());

            setPushMessage({ 
                title: order.isVipAssigning ? '⭐ ĐƠN HÀNG ƯU TIÊN' : '🚀 ĐƠN MỚI GẦN BẠN', 
                message: order.pickupAddress ? `Điểm đón: ${order.pickupAddress}` : 'Bạn là tài xế gần nhất!'
            });
        }
        // Kích hoạt còi báo động cho đơn gán gần nhất
        startAlarm();
    };
    window.addEventListener('driver_nearest_order_assignment', handleNearestAssign);

    return () => {
      window.removeEventListener('stop_alarm_event', handleStopEvent);
      window.removeEventListener('stop_warning_alarm_event', stopWarningAlarm);
      window.removeEventListener('play_warning_alarm_event', startWarningAlarm);
      window.removeEventListener('driver_idle_warning_event', startWarningAlarm);
      window.removeEventListener('driver_new_order', handleNewOrderEvent);
      window.removeEventListener('driver_order_accepted', handleStopEvent);
      window.removeEventListener('driver_order_picked_up', handleStopEvent);
      window.removeEventListener('driver_order_completed', handleStopEvent);
      window.removeEventListener('driver_order_cancelled', handleStopEvent);
      window.removeEventListener('driver_order_deleted_event', handleStopEvent);
      window.removeEventListener('driver_force_assigned', handleForceAssign);
      window.removeEventListener('driver_nearest_order_assignment', handleNearestAssign);
    };
  }, [startAlarm, stopAlarm, startWarningAlarm, stopWarningAlarm]);

  useEffect(() => {
    // 1) Lắng nghe sự kiện từ axios interceptor
    const handleUnauthorized = (e) => {
      setLogoutAlert(e.detail?.message || 'Phiên đăng nhập không hợp lệ.');
    };
    window.addEventListener('api_unauthorized', handleUnauthorized);

    const handleUpgradeRequired = (e) => {
      if (e.detail && e.detail.config) {
        setForceUpdateConfig(e.detail.config);
      }
    };
    window.addEventListener('api_upgrade_required', handleUpgradeRequired);

    const handlePush = (e) => {
      // 1) Nếu là cảnh báo treo app từ FCM Foreground
      if (e.detail?.type === 'IDLE_WARNING') {
        const pushData = e.detail.data || {};
        window.dispatchEvent(new CustomEvent('driver_idle_warning_event', {
          detail: {
            level: Number(pushData.level || 1),
            message: e.detail.body || '',
            lockedUntil: pushData.lockedUntil || null
          }
        }));
        loadProfile();
        return;
      }

      // 2) Nếu là cảnh báo thời gian lấy/giao đơn (15p lấy hàng / 35p giao hàng) từ FCM Foreground
      if (e.detail?.type === 'ORDER_LATE_PICKUP' || e.detail?.type === 'ORDER_LATE_DELIVERY') {
        const pushData = e.detail.data || {};
        const orderId = e.detail.orderId || pushData.orderId || null;
        const warnKey = `${orderId}_${e.detail.type}`;
        if (window.__lastOrderTimeWarningKey === warnKey && Date.now() - (window.__lastOrderTimeWarningAt || 0) < 3000) {
          return;
        }
        window.__lastOrderTimeWarningKey = warnKey;
        window.__lastOrderTimeWarningAt = Date.now();

        setPushMessage({
          title: e.detail.title || '⏰ Cảnh báo thời gian đi đơn',
          message: e.detail.body || 'Bạn hãy nhanh chóng xử lý đơn hàng!',
          orderId,
          isWarning: true
        });
        window.dispatchEvent(new CustomEvent('play_warning_alarm_event'));
        window.dispatchEvent(new CustomEvent('driver_order_time_warning', {
          detail: {
            type: e.detail.type === 'ORDER_LATE_PICKUP' ? 'LATE_PICKUP' : 'LATE_DELIVERY',
            orderId,
            orderCode: pushData.orderCode || '',
            title: e.detail.title,
            message: e.detail.body
          }
        }));
        return;
      }

      if (Date.now() - appStartTimeRef.current < 5000) {
         console.log("Bỏ qua FCM push lúc khởi động app");
         return;
      }
      if (Date.now() - lastResumeTimeRef.current < 2000) {
         console.log("Bỏ qua FCM push do OS flush khi app vừa resume");
         return;
      }
      // Nếu là sự kiện đơn mới thì FCM_foreground sẽ nổ trực tiếp driver_new_order để xử lý chung
      // Dù tiêu đề là gì (Gán đơn, Đơn mới, Điều phối), cứ có Push tới là bắt App tải lại data ngầm cho chắc
      window.dispatchEvent(new CustomEvent('driver_new_order', { detail: { pickupAddress: "Vào xem chi tiết ngay", _id: e.detail.orderId || null, isDummy: true } }));
      
      if (!e.detail.title || !e.detail.title.toUpperCase().includes('MỚI')) {
         setPushMessage({ title: e.detail.title, message: e.detail.body });
      }
    };
    window.addEventListener('fcm_foreground_alert', handlePush);

    return () => {
      window.removeEventListener('api_unauthorized', handleUnauthorized);
      window.removeEventListener('api_upgrade_required', handleUpgradeRequired);
      window.removeEventListener('fcm_foreground_alert', handlePush);
    };
  }, [loadProfile]);

  useEffect(() => {
    // Tắt chuông khi bấm vào Local Notification hoặc FCM Notification (App đang chạy ngầm)
    let localNotifSub = null;
    let fcmActionSub = null;
    let backBtnSub = null;

    if (Capacitor.isNativePlatform()) {
      backBtnSub = CapacitorApp.addListener('backButton', () => {
        const currentPath = locationRef.current?.pathname || '/';
        if (currentPath !== '/' && currentPath !== '/login') {
          navigateRef.current('/', { replace: true });
        }
      });

      import('@capacitor/local-notifications').then(({ LocalNotifications }) => {
          LocalNotifications.createChannel({
            id: 'aloshipp_push_channel_v8',
            name: 'Kênh Báo Đơn Trong App',
            description: 'Kênh âm báo ưu tiên cho đơn hàng',
            importance: 5,
            visibility: 1,
            sound: Capacitor.getPlatform() === 'ios' ? 'chuong.mp3' : 'chuong',
            vibration: true
          });
          LocalNotifications.createChannel({
            id: 'aloshipp_push_channel_v9',
            name: 'Kênh Báo Đơn Ngoài App',
            description: 'Kênh âm báo ưu tiên cho đơn hàng (FCM)',
            importance: 5,
            visibility: 1,
            sound: Capacitor.getPlatform() === 'ios' ? 'thongbaongoaiapp.mp3' : 'thongbaongoaiapp',
            vibration: true
          });
          LocalNotifications.createChannel({
            id: 'aloshipp_warning_channel_v1',
            name: 'Kênh Cảnh Báo Hệ Thống & Thời Gian Đơn',
            description: 'Kênh âm báo cảnh báo treo app và thời gian lấy/giao đơn (15p/35p)',
            importance: 5,
            visibility: 1,
            sound: Capacitor.getPlatform() === 'ios' ? 'chuong_canhbao.mp3' : 'chuong_canhbao',
            vibration: true
          });
        localNotifSub = LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
          lastPushTapTimeRef.current = Date.now();
          window.dispatchEvent(new CustomEvent('stop_alarm_event'));
          window.dispatchEvent(new CustomEvent('stop_warning_alarm_event'));
          const extra = action?.notification?.extra || {};
          if ((extra.type === 'ORDER_LATE_DELIVERY' || extra.type === 'ORDER_LATE_PICKUP') && extra.orderId) {
            navigateRef.current(`/order/${extra.orderId}`, { replace: true });
          } else {
            navigateRef.current('/', { replace: true });
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('focus_available_orders'));
              window.dispatchEvent(new CustomEvent('refresh_data'));
            }, 100);
          }
        });
      }).catch(console.error);

      import('@capacitor-firebase/messaging').then(({ FirebaseMessaging }) => {
        FirebaseMessaging.createChannel({
            id: 'aloshipp_push_channel_v9',
            name: 'Kênh Báo Đơn Ngoài App',
            description: 'Kênh âm báo ưu tiên cho đơn hàng (FCM)',
            importance: 5,
            visibility: 1,
            sound: Capacitor.getPlatform() === 'ios' ? 'thongbaongoaiapp.mp3' : 'thongbaongoaiapp',
            vibration: true
        }).catch(e => console.log('FCM createChannel error:', e));
        FirebaseMessaging.createChannel({
            id: 'aloshipp_warning_channel_v1',
            name: 'Kênh Cảnh Báo Hệ Thống & Thời Gian Đơn',
            description: 'Kênh âm báo cảnh báo treo app và thời gian lấy/giao đơn (15p/35p)',
            importance: 5,
            visibility: 1,
            sound: Capacitor.getPlatform() === 'ios' ? 'chuong_canhbao.mp3' : 'chuong_canhbao',
            vibration: true
        }).catch(e => console.log('FCM warning createChannel error:', e));
        fcmActionSub = FirebaseMessaging.addListener('notificationActionPerformed', (event) => {
          lastPushTapTimeRef.current = Date.now();
          window.dispatchEvent(new CustomEvent('stop_alarm_event'));
          window.dispatchEvent(new CustomEvent('stop_warning_alarm_event'));
          const notifData = event?.notification?.data || {};
          const notifType = notifData.type;
          if ((notifType === 'ORDER_LATE_DELIVERY' || notifType === 'ORDER_LATE_PICKUP') && notifData.orderId) {
            navigateRef.current(`/order/${notifData.orderId}`, { replace: true });
          } else {
            navigateRef.current('/', { replace: true });
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('focus_available_orders'));
              window.dispatchEvent(new CustomEvent('refresh_data'));
            }, 100);
          }
          loadProfile();
        });
      }).catch(console.error);
    }

    return () => {
      if (localNotifSub) Promise.resolve(localNotifSub).then(s => s?.remove && s.remove()).catch(() => {});
      if (fcmActionSub) Promise.resolve(fcmActionSub).then(s => s?.remove && s.remove()).catch(() => {});
      if (backBtnSub) Promise.resolve(backBtnSub).then(s => s?.remove && s.remove()).catch(() => {});
    };
  }, [loadProfile]);

  const currentDriverId = driver?._id || driver?.id;

  useEffect(() => {
    if (currentDriverId) {
      // Bật Màng Lọc Cảnh Báo Khẩn (Firebase Push)
      const setupPush = async () => {
        try {
          const token = await requestFirebaseToken();
          if (token) {
            await api.post('/api/auth/fcm-token', { token });
            console.log('[PUSH] Setup thành công, chạy nền...');
          }
        } catch (e) {
          console.error('Không lưu được Thiết Bị!', e);
        }
      };
      setupPush();

      // Loa kêu khi Lái xe đang Mở Màn Hình
      const unsubForeground = setupForegroundListener((payload) => {
        console.log('[FCM] FOREGROUND ALERT:', payload);
        const title = payload.notification?.title || 'Thông báo';
        const body = payload.notification?.body || '';
        const orderId = payload.data?.orderId || null;
        const type = payload.data?.type || null;
        // Phát tín hiệu ra toàn App thay vì che màn hình ngay
        window.dispatchEvent(new CustomEvent('fcm_foreground_alert', {
          detail: { title, body, orderId, type, data: payload.data || {} }
        }));
      });

      socketRef.current = io(SOCKET_URL, { 
        transports: ['polling', 'websocket'],
        auth: { token: localStorage.getItem('driver_token') }
      });
      window.driverSocket = socketRef.current;
      
      socketRef.current.emit('driver_join', currentDriverId);

      // ĐỒNG BỘ THỜI GIAN VỚI SERVER (Bù trừ độ trễ RTT/2 & giữ giá trị đã đồng bộ từ HTTP)
      if (typeof window.serverTimeOffset !== 'number') {
        window.serverTimeOffset = 0;
      }
      socketRef.current.on('pong', (data) => {
        if (data && typeof data.timestamp === 'number') {
          const now = Date.now();
          const rtt = typeof data.clientSentAt === 'number' ? Math.max(0, now - data.clientSentAt) : 0;
          window.serverTimeOffset = (data.timestamp + Math.round(rtt / 2)) - now;
        }
      });
      
      const sendPing = () => {
        socketRef.current?.emit('ping', { clientSentAt: Date.now() });
      };
      const pingInterval = setInterval(sendPing, 30000);
      sendPing(); // Gọi ngay lần đầu
      socketRef.current.on('connect', () => { sendPing(); window.dispatchEvent(new CustomEvent('driver_refresh_orders_data')); });

      socketRef.current.on('force_logout', (data) => {
        setLogoutAlert(data.message || 'Tài khoản của bạn đã được đăng nhập ở thiết bị khác!');
      });

      socketRef.current.on('driver_status_updated', (data) => {
        if (data.unlockIdle) {
          window.dispatchEvent(new CustomEvent('stop_warning_alarm_event'));
          window.dispatchEvent(new CustomEvent('driver_idle_unlocked_event', { detail: data }));
          setPushMessage({
            title: '🔓 ĐÃ MỞ KHÓA TREO APP',
            message: 'Admin đã mở khóa cảnh báo treo app cho bạn. Bạn có thể bật Online nhận đơn bình thường!'
          });
          loadProfile();
          return;
        }
        if (data.status === 'active') {
          setPushMessage({
            title: '🎉 CHÚC MỪNG',
            message: 'Admin đã duyệt! Bạn đã trở thành tài xế chính thức của AloShipp và có thể nhận đơn ngay.'
          });
          loadProfile(); // Tải lại thông tin để mở khóa nút Online
        } else if (data.status === 'banned') {
          setLogoutAlert('Tài khoản của bạn đã bị khóa bởi Admin!');
        }
      });

      socketRef.current.on('driver_idle_warning', (data) => {
        window.dispatchEvent(new CustomEvent('driver_idle_warning_event', { detail: data }));
        loadProfile();
      });

      socketRef.current.on('driver_idle_unlocked', (data) => {
        window.dispatchEvent(new CustomEvent('stop_warning_alarm_event'));
        window.dispatchEvent(new CustomEvent('driver_idle_unlocked_event', { detail: data }));
        if (data?.message) {
          setPushMessage({
            title: '🔓 ĐÃ MỞ KHÓA TREO APP',
            message: data.message
          });
        }
        loadProfile();
      });

      socketRef.current.on('driver_tier_upgraded', (data) => {
        loadProfile();
        window.dispatchEvent(new CustomEvent('driver_tier_upgraded_event', { detail: data }));
      });

      socketRef.current.on('driver_weekly_reset', (data) => {
        loadProfile();
        window.dispatchEvent(new CustomEvent('driver_weekly_reset_event', { detail: data }));
      });

      socketRef.current.on('rain_mode_changed', (data) => {
        window.dispatchEvent(new CustomEvent('rain_mode_changed_event', { detail: data }));
      });

      const handleSocketOrderTimeWarning = (data) => {
        const orderId = data?.orderId || null;
        const warnType = data?.type === 'LATE_PICKUP' ? 'ORDER_LATE_PICKUP' : 'ORDER_LATE_DELIVERY';
        const warnKey = `${orderId}_${warnType}`;
        if (window.__lastOrderTimeWarningKey === warnKey && Date.now() - (window.__lastOrderTimeWarningAt || 0) < 3000) {
          return;
        }
        window.__lastOrderTimeWarningKey = warnKey;
        window.__lastOrderTimeWarningAt = Date.now();

        const title = data?.title || '⏰ Cảnh báo thời gian đi đơn';
        const message = data?.message || 'Bạn hãy nhanh chóng xử lý đơn hàng!';

        setPushMessage({
          title,
          message,
          orderId,
          isWarning: true
        });

        // Phát chuông cảnh báo trong app (chuong_canhbao.mp3 + rung)
        window.dispatchEvent(new CustomEvent('play_warning_alarm_event'));
        window.dispatchEvent(new CustomEvent('driver_order_time_warning', { detail: data }));

        // Nếu màn hình đang ẩn / chạy ngầm trên Web mà không qua FCM, bắn thêm thông báo trình duyệt ngoài màn hình
        if (!Capacitor.isNativePlatform() && document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted') {
          try {
            const notif = new Notification(title, {
              body: message,
              icon: '/logoALOSHIPP.png',
              requireInteraction: true
            });
            notif.onclick = () => {
              window.focus();
              window.dispatchEvent(new CustomEvent('stop_warning_alarm_event'));
              if (orderId) navigateRef.current(`/order/${orderId}`, { replace: true });
              notif.close();
            };
          } catch (e) {}
        }
      };

      socketRef.current.on('driver_order_time_warning', handleSocketOrderTimeWarning);
      socketRef.current.on('order_time_warning', handleSocketOrderTimeWarning);

      socketRef.current.on('driver_updated', () => {
        loadProfile();
      });

      socketRef.current.on('driver_forced_offline', (data) => {
        setPushMessage({
          title: '⚠️ TẠM DỪNG NHẬN ĐƠN',
          message: data?.message || 'Admin đã chuyển bạn sang trạng thái Offline.'
        });
        loadProfile();
      });

      socketRef.current.on('driver_deleted', () => {
        setLogoutAlert('Tài khoản của bạn đã bị xóa khỏi hệ thống!');
      });

      socketRef.current.on('force_app_update', async (config) => {
        if (Capacitor.isNativePlatform()) {
          try {
            const info = await CapacitorApp.getInfo();
            if (compareVersions(info.version, config.minVersion) < 0) {
              setForceUpdateConfig(config);
            }
          } catch(e) {}
        }
      });

      const forwardEvents = ['new_order', 'order_accepted', 'order_cancelled', 'order_picked_up', 'order_delivering', 'order_completed', 'wallet_updated', 'debt_updated', 'order_deleted_event', 'refresh_orders_data', 'order_updated', 'force_assigned', 'nearest_order_assignment'];
      forwardEvents.forEach(event => {
        socketRef.current.on(event, (data) => {
          if (data && typeof data === 'object') {
            data._receivedPerfNow = performance.now();
            if (typeof data.serverTime === 'number') {
              window.serverTimeOffset = data.serverTime - Date.now();
            }
          }
          if (event === 'new_order') {
            const driverRate = driverRef.current?.commissionRate || 15;
            if (data && data.commissionRate != null && Number(data.commissionRate) !== Number(driverRate)) {
              return; // Bỏ qua đơn hàng không khớp chiết khấu
            }
          }
          window.dispatchEvent(new CustomEvent(`driver_${event}`, { detail: data }));
        });
      });

        return () => {
          clearInterval(pingInterval);
          if (typeof unsubForeground === 'function') unsubForeground();
          if (socketRef.current) socketRef.current.disconnect();
          window.driverSocket = null;
        };
    }
  }, [currentDriverId, loadProfile]);

  const handleForceLogoutClose = () => {
    setLogoutAlert(null);
    logout();
    navigate('/login');
  };

  return (
    <>
      {forceUpdateConfig && <ForceUpdateModal config={forceUpdateConfig} />}
      <div className="driver-app-shell h-[100dvh] w-full relative overflow-hidden">
      <AnimatePresence initial={false} custom={direction}>
        <Routes location={location} key={location.pathname}>
          <Route path="/login" element={driver ? <Navigate to="/" /> : <AnimatedPage direction={direction}><Login /></AnimatedPage>} />
          <Route path="/register" element={driver ? <Navigate to="/" /> : <AnimatedPage direction={direction}><Register /></AnimatedPage>} />
          <Route path="/" element={<PrivateRoute><AnimatedPage direction={direction}><Home /></AnimatedPage></PrivateRoute>} />
          <Route path="/order/:id" element={<PrivateRoute><AnimatedPage direction={direction}><OrderDetail /></AnimatedPage></PrivateRoute>} />
          <Route path="/my-orders" element={<PrivateRoute><AnimatedPage direction={direction}><MyOrders /></AnimatedPage></PrivateRoute>} />
          <Route path="/earnings" element={<PrivateRoute><AnimatedPage direction={direction}><Earnings /></AnimatedPage></PrivateRoute>} />
          <Route path="/profile" element={<PrivateRoute><AnimatedPage direction={direction}><Profile /></AnimatedPage></PrivateRoute>} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/privacy-policy.html" element={<PrivacyPolicy />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </AnimatePresence>

      <AlertModal 
        isOpen={!!logoutAlert}
        title="Đăng xuất bắt buộc"
        message={logoutAlert}
        onConfirm={handleForceLogoutClose}
        isError={true}
      />
      {pushMessage && (
        <div className="fixed top-2 left-2 right-2 z-[9999] animate-[slideDown_0.3s_ease-out] flex justify-center pointer-events-none safe-pt">
          <div 
            onClick={() => {
              window.dispatchEvent(new CustomEvent('stop_alarm_event'));
              window.dispatchEvent(new CustomEvent('stop_warning_alarm_event'));
              const targetOrderId = pushMessage.orderId;
              setPushMessage(null);
              if (targetOrderId) {
                navigate(`/order/${targetOrderId}`);
              } else {
                navigate('/');
              }
            }}
            className={`cursor-pointer bg-surface-900 border shadow-sm rounded-xl p-2.5 flex items-center gap-3 w-full max-w-md pointer-events-auto active:scale-[0.98] transition-transform ${
              pushMessage.isWarning
                ? 'border-red-500 ring-2 ring-red-500/70'
                : 'border-surface-700 ring-2 ring-brand-500/50'
            }`}
          >
            <span className="text-xl animate-pulse shrink-0">{pushMessage.isWarning ? '🚨' : '🔔'}</span>
            <div className="flex-1 min-w-0">
              <h3 className={`text-[13px] font-bold truncate ${pushMessage.isWarning ? 'text-amber-400' : 'text-brand-200'}`}>
                {pushMessage.title || "Có đơn hàng mới"}
              </h3>
              <p className="text-[11px] text-surface-200 line-clamp-2 mt-0.5">{pushMessage.message?.replace(/\n/g, ' 🔜 ')}</p>
            </div>
            <div className="shrink-0 bg-red-600 text-white text-[10px] font-black px-3 py-2 rounded-lg ml-1 shadow-sm uppercase tracking-wider">
              🔕 TẮT
            </div>
          </div>
        </div>
      )}
      <NearestOrderPopup />
      <IdleWarningModal />
    </div>
    </>
  );
}

export default function App() {
  return (
    <GpsProvider>
      <AppContent />
    </GpsProvider>
  );
}
