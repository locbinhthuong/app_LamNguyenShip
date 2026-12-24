import React from 'react';
import { AnimatePresence } from 'framer-motion';
import { Phone } from 'lucide-react';
import AnimatedPage from './AnimatedPage';
import useNotificationBadge from '../hooks/useNotificationBadge';

/** Shared presentation only. Authentication, navigation and notifications stay in each layout. */
export default function AppShell({ items, pathname, onNavigate, direction, shop = false, children }) {
  const hasUnread = useNotificationBadge(pathname);
  const navigation = () => items.map((item) => {
    const active = pathname === item.path || (item.path === '/' && pathname === '/customer');
    return (
      <button key={item.path} type="button" onClick={() => onNavigate(item)}
        className={`app-nav-item ${active ? 'is-active' : ''}`}
        aria-label={item.name} aria-current={active ? 'page' : undefined}>
        <span className="app-nav-icon">{item.icon}{item.badge && hasUnread && <i className="app-nav-dot" />}</span>
        <span>{item.name}</span>
      </button>
    );
  });

  return (
    <div className={`app-shell ${shop ? 'app-shell-shop' : ''}`}>
      <aside className="app-sidebar">
        <div className="app-sidebar-brand"><img src="/logoALOSHIPP.png" alt="AloShipp" /><span>{shop ? 'Cửa hàng' : 'Khách hàng'}</span></div>
        <nav aria-label="Điều hướng chính">{navigation()}</nav>
        {!shop && <div className="app-sidebar-contact">
          <a href="tel:0765120777"><Phone size={16} />0765 120 777</a>
          <div><a href="https://facebook.com" target="_blank" rel="noopener noreferrer">Facebook</a><a href="https://tiktok.com" target="_blank" rel="noopener noreferrer">TikTok</a><a href="https://zalo.me/0765120777" target="_blank" rel="noopener noreferrer">Zalo</a></div>
        </div>}
      </aside>
      <main className="app-stage">
        <div className="app-route-viewport">
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <AnimatedPage key={pathname} direction={direction}>{children}</AnimatedPage>
          </AnimatePresence>
        </div>
        <nav className="app-bottom-nav" aria-label="Điều hướng chính">{navigation()}</nav>
      </main>
    </div>
  );
}
