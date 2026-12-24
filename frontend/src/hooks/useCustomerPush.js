import {useEffect} from 'react';
import {useNavigate} from 'react-router-dom';
import {Capacitor} from '@capacitor/core';
import {FirebaseMessaging} from '@capacitor-firebase/messaging';
import {requestFirebaseToken,setupForegroundListener,revokeFirebaseToken} from '../utils/firebase';
import {api} from '../services/api';
import {useToast} from '../context/ToastContext';
import {claimCustomerAlert,playCustomerPing} from '../utils/customerAlerts';

export function safeNotificationPath(value){try{const u=new URL(value||'/customer/notifications','https://aloshipp.com');return u.origin==='https://aloshipp.com'&&/^\/(customer|shop)\/(order\/[^/]+|notifications)(\?|$)/.test(u.pathname+u.search)?u.pathname+u.search:'/customer/notifications'}catch{return '/customer/notifications'}}
export async function enableCustomerPush(ask=true){
 if(!localStorage.getItem('customerToken'))return false;
 const account=localStorage.getItem('customerToken');const token=await requestFirebaseToken(ask);if(!token||account!==localStorage.getItem('customerToken'))return false;
 await api.post('/auth/fcm-token',{token});localStorage.setItem('customerPushToken',token);return true;
}
export async function revokeCustomerPush(){const token=localStorage.getItem('customerPushToken');if(token)try{await api.delete('/auth/fcm-token',{data:{token}})}catch{}try{await revokeFirebaseToken()}catch{}localStorage.removeItem('customerPushToken')}
export default function useCustomerPush(){
 const navigate=useNavigate(),{showToast}=useToast();
 useEffect(()=>{
  const refresh=()=>enableCustomerPush(false).catch(()=>{});refresh();window.addEventListener('auth_change',refresh);
  const open=value=>{const path=safeNotificationPath(value);if(!localStorage.getItem('customerToken')){sessionStorage.setItem('pendingNotificationPath',path);navigate('/login')}else navigate(path)};
  const resume=()=>{const path=sessionStorage.getItem('pendingNotificationPath');if(path&&localStorage.getItem('customerToken')){sessionStorage.removeItem('pendingNotificationPath');open(path)}};window.addEventListener('auth_change',resume);
  const unsubscribe=setupForegroundListener(payload=>{
   if(!localStorage.getItem('customerToken'))return;
   const data=payload.data||{};if(!claimCustomerAlert(data.eventId))return;
   if(!document.hidden){showToast(payload.notification?.title||data.title||'Thông báo AloShipp','info',6000);playCustomerPing()}
   if(data.kind==='order')window.dispatchEvent(new CustomEvent('customer_order_notification',{detail:{_id:data.eventId,orderId:data.orderId,kind:data.orderEventKind,status:data.status,title:data.title,message:data.body,createdAt:new Date().toISOString()}}));
   else window.dispatchEvent(new Event('announcements_changed'));
   window.dispatchEvent(new Event('customer_bell_ring'));window.dispatchEvent(new Event('refresh_orders_data'));
  });
  const listeners=[];
  if(Capacitor.isNativePlatform()){
   listeners.push(FirebaseMessaging.addListener('notificationActionPerformed',event=>open(event.notification?.data?.url)));
   listeners.push(FirebaseMessaging.addListener('tokenReceived',event=>{const account=localStorage.getItem('customerToken');if(account)api.post('/auth/fcm-token',{token:event.token}).then(()=>{if(localStorage.getItem('customerToken')===account)localStorage.setItem('customerPushToken',event.token)}).catch(()=>{})}));
  }
  return()=>{unsubscribe?.();window.removeEventListener('auth_change',refresh);window.removeEventListener('auth_change',resume);listeners.forEach(p=>p.then(l=>l.remove()).catch(()=>{}))};
 },[navigate,showToast]);
}
