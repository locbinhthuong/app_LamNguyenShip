import AppShell from './AppShell';
import React, { useEffect } from 'react';
import { Outlet, useNavigate, useLocation, useOutlet, useNavigationType } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import AnimatedPage from './AnimatedPage';
import { Search, Clock, Bell, User, BarChart2, Store } from 'lucide-react';
import { requestFirebaseToken, setupForegroundListener } from '../utils/firebase';
import { updateFcmToken } from '../services/api';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';

const ShopLayout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const outlet = useOutlet();
  const navType = useNavigationType();
  const direction = location.state?.direction || (navType === 'POP' ? -1 : 1);
  const isAuthenticated = !!localStorage.getItem('customerToken');

  useEffect(() => {
    const initFirebase = async () => {
      if (isAuthenticated) {
        const token = await requestFirebaseToken();
        if (token) {
          try {
            await updateFcmToken(token);
            console.log('Cập nhật FCM Token Customer thành công.');
          } catch (error) {
            console.error('Lỗi cập nhật FCM Token Customer:', error);
          }
        }
      }
    };

    initFirebase();

    const unsubscribe = setupForegroundListener((payload) => {
      const title = payload.notification?.title || 'Thông báo';
      const body = payload.notification?.body || '';
      if (Notification.permission === 'granted') {
        new Notification(title, { body, icon: '/logoALOSHIPP.png' });
      }
    });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [isAuthenticated]);

  const navItems = [
    { name: 'Trang chủ', path: '/shop', icon: <Search size={22} /> },
    { name: 'Cửa hàng', path: '/shop/orders', icon: <Store size={22} />, requiresAuth: true },
    { name: 'Thống kê', path: '/shop/statistics', icon: <BarChart2 size={22} />, requiresAuth: true },
    { name: 'Hoạt động', path: '/shop/activity', icon: <Clock size={22} />, requiresAuth: true },
    { name: 'Thông báo', path: '/shop/notifications', icon: <Bell size={22} />, badge: true, requiresAuth: true },
    { name: 'Tài khoản', path: '/shop/profile', icon: <User size={22} />, requiresAuth: true }
  ];

  const handleNavClick = async (item) => {
    if (Capacitor.isNativePlatform()) {
      try {
        await Haptics.impact({ style: ImpactStyle.Light });
      } catch (e) {}
    }
    const currIndex = navItems.findIndex(n => n.path === location.pathname || (n.path === '/shop' && location.pathname === '/shop'));
    const targetIndex = navItems.findIndex(n => n.path === item.path);
    const direction = targetIndex > currIndex ? 1 : -1;

    if (item.requiresAuth && !isAuthenticated) {
      localStorage.setItem('intendedService', 'home');
      navigate('/login', { state: { direction: 1 } });
    } else {
      navigate(item.path, { state: { direction } });
    }
  };

  return (
    <AppShell items={navItems} pathname={location.pathname} onNavigate={handleNavClick} direction={direction} shop={true}>
      {outlet}
    </AppShell>
  );
};

export default ShopLayout;
