// Register before Firebase so its default click handler cannot swallow navigation.
self.addEventListener('notificationclick',event=>{
 event.notification.close();event.stopImmediatePropagation();
 const data=event.notification.data||{},payload=data.FCM_MSG?.data||data;
 let url;try{url=new URL(payload.url||'/customer/notifications',self.location.origin)}catch{url=new URL('/customer/notifications',self.location.origin)}
 if(url.origin!==self.location.origin)url=new URL('/customer/notifications',self.location.origin);
 event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(async windows=>{
  const client=windows.find(w=>new URL(w.url).origin===self.location.origin);
  if(client){await client.navigate(url.href);return client.focus()}return clients.openWindow(url.href);
 }));
});
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

const firebaseConfig = {
  apiKey: "AIzaSyDKtfeIjHhYNJAbuw0G8sLQzRh83GDijMg",
  authDomain: "aloshipp.firebaseapp.com",
  projectId: "aloshipp",
  storageBucket: "aloshipp.firebasestorage.app",
  messagingSenderId: "479618310997",
  appId: "1:479618310997:web:f4a52cf8e55e0eb6ab05dc",
  measurementId: "G-6BWXCXWGPD"
};

// Cài đặt app bóng ma dưới nền
firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

// Notification payloads are displayed by FCM; do not show a duplicate.
messaging.onBackgroundMessage(() => {});
