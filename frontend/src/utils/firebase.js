import { initializeApp } from "firebase/app";
import { getMessaging, getToken, deleteToken, onMessage } from "firebase/messaging";
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { FirebaseMessaging } from '@capacitor-firebase/messaging';

const firebaseConfig = {
  apiKey: "AIzaSyDKtfeIjHhYNJAbuw0G8sLQzRh83GDijMg",
  authDomain: "aloshipp.firebaseapp.com",
  projectId: "aloshipp",
  storageBucket: "aloshipp.firebasestorage.app",
  messagingSenderId: "479618310997",
  appId: "1:479618310997:web:f4a52cf8e55e0eb6ab05dc",
  measurementId: "G-6BWXCXWGPD"
};

// Khởi tạo app Firebase gốc
const app = initializeApp(firebaseConfig);

// Lấy module Messaging
let messaging = null;

// Kiểm tra xem trình duyệt có hỗ trợ API không
if (typeof window !== 'undefined' && 'Notification' in window) {
  messaging = getMessaging(app);
}

export const requestFirebaseToken = async (askPermission = false) => {
  if (Capacitor.isNativePlatform()) {
    try {
      // 1. Đăng ký nhận push từ HĐH
      let permStatus = await PushNotifications.checkPermissions();
      if (askPermission && ['prompt','prompt-with-rationale'].includes(permStatus.receive)) {
        permStatus = await PushNotifications.requestPermissions();
      }
      
      if (permStatus.receive !== 'granted') {
        console.warn("LỖI_QUYỀN NATIVE: Người dùng từ chối quyền push");
        return null;
      }
      if(Capacitor.getPlatform()==='android') await PushNotifications.createChannel({id:'aloshipp_customer_updates_v1',name:'Đơn hàng và ưu đãi AloShipp',importance:4,visibility:1,vibration:true});
      return new Promise((resolve) => {
        let timeoutId;
        let regListenerPromise = null;
        let errListenerPromise = null;

        const cleanupListeners = () => {
          if (timeoutId) clearTimeout(timeoutId);
          if (regListenerPromise) regListenerPromise.then(l => l.remove()).catch(() => {});
          if (errListenerPromise) errListenerPromise.then(l => l.remove()).catch(() => {});
        };

        // Lắng nghe sự kiện đăng ký thành công từ APNs / FCM
        regListenerPromise = PushNotifications.addListener('registration', async () => {
          try {
            cleanupListeners();
            // Đợi thêm 500ms cho chắc ăn rồi lấy FCM token
            await new Promise(r => setTimeout(r, 500));
            const { token } = await FirebaseMessaging.getToken();
            resolve(token);
          } catch (err) {
            cleanupListeners();
            console.error("Lỗi lấy FCM token sau khi có APNs:", err);
            resolve(null);
          }
        });

        // Lắng nghe lỗi APNs
        errListenerPromise = PushNotifications.addListener('registrationError', (error) => {
          cleanupListeners();
          console.error("Lỗi APNs:", error);
          resolve(null);
        });

        // Xin cấp Token
        PushNotifications.register();
        
        // Cầu chì an toàn: Nếu không trả lời sau 10 giây thì bỏ qua để không treo App
        timeoutId = setTimeout(() => {
          cleanupListeners();
          resolve(null);
        }, 10000);
      });
      
    } catch (err) {
      console.error("LỖI NATIVE PUSH: ", err);
      return null;
    }
  } else {
    // ---- Môi trường WEB / PWA ----
    if (!messaging) {
      console.error("LỖI_HỆ_THỐNG: Trình duyệt chặn Firebase Messaging.");
      return null;
    }
    
    try {
      if(typeof Notification==='undefined' || !('serviceWorker' in navigator)) return null;
      const permission = askPermission ? await Notification.requestPermission() : Notification.permission;
      if (permission === 'granted') {
        try {
          const registration=await navigator.serviceWorker.register('/firebase-messaging-sw.js',{scope:'/firebase-cloud-messaging-push-scope'});
          const currentToken = await getToken(messaging, {
            serviceWorkerRegistration: registration,
            vapidKey: "BJFyR5tb1wUHs920cM9Kj-AXcN1jnXJ8QaGC4wcboezCYW9pWbUytVMUum7r9VloT0eoMl_evcFhdIM-iOwMu-4"
          });
          if (currentToken) return currentToken;
          else {
            console.error("LỖI_TOKEN: Firebase trả về rỗng.");
            return null;
          }
        } catch (err) {
          console.error("LỖI_GET_TOKEN: " + err.message);
          return null;
        }
      } else {
        console.warn("LỖI_QUYỀN: Người dùng từ chối quyền push: " + permission);
        return null;
      }
    } catch (error) {
      console.error('LỖI_NGOẠI_LỆ: catch request: ' + error.message);
      return null;
    }
  }
};

export const setupForegroundListener = (callback) => {
  if (Capacitor.isNativePlatform()) {
    const listener = FirebaseMessaging.addListener('notificationReceived', (event) => {
      const payload = {
        notification: {
          title: event.notification.title,
          body: event.notification.body
        },
        data: event.notification.data
      };
      callback(payload);
    });
    return () => {
      listener.then(l => l.remove()).catch(() => {});
    };
  } else {
    if (!messaging) return null;
    return onMessage(messaging, (payload) => {
      callback(payload);
    });
  }
};

export async function revokeFirebaseToken() {
 if(Capacitor.isNativePlatform()) {await FirebaseMessaging.deleteToken();await PushNotifications.unregister();}
 else if(messaging) await deleteToken(messaging);
}
