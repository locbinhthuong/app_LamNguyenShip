import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Home, ClipboardList, BarChart3, User, Settings, ShieldCheck, Flower2, Power, Gift } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getFullImageUrl } from '../services/api';

export function DriverHeader({ onToggle, busy = false, statusLabel, children }) {
  const { driver, setOnline } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isLocked = driver?.idleLockedUntil && new Date(driver.idleLockedUntil).getTime() > Date.now();
  const toggle = async () => {
    if (saving || busy) return;
    if (onToggle) return onToggle();
    setSaving(true);
    setError('');
    try { await setOnline(!driver?.isOnline); }
    catch (err) { setError(err.response?.data?.message || 'Không thể đổi trạng thái. Vui lòng thử lại.'); }
    finally { setSaving(false); }
  };
  return <header className="driver-header safe-pt">
    <div className="driver-header-inner">
      <div className="driver-topline">
        <Link to="/" aria-label="AloShipp, trang chủ"><img className="driver-logo" src="/logoALOSHIPP.png" alt="AloShipp" /></Link>
        <span className="driver-season"><Flower2 size={15} /> Tài xế · Tết</span>
        <button className={`driver-status ${isLocked ? 'is-locked' : driver?.isOnline ? 'is-online' : ''}`} onClick={toggle} disabled={busy || saving} aria-pressed={Boolean(driver?.isOnline)}>
          <span className="driver-status-dot" />{busy || saving ? 'Đang cập nhật…' : isLocked ? 'Đang khóa' : statusLabel || (driver?.isOnline ? 'Đang nhận đơn' : 'Đang nghỉ')}
        </button>
        <Link className="driver-icon-button" to="/profile" aria-label="Cài đặt và hồ sơ"><Settings size={19} /></Link>
      </div>
      <Link to="/profile" className="driver-identity">
        <span className="driver-avatar">{driver?.avatar ? <img src={getFullImageUrl(driver.avatar)} alt="" /> : (driver?.name?.charAt(0) || 'T')}</span>
        <span className="driver-identity-text"><strong>{driver?.name || 'Tài xế'}</strong><small>{driver?.driverCode || 'Hồ sơ tài xế'}{driver?.vehicleType ? ` · ${{ motorcycle: 'Xe máy', bike: 'Xe đạp', car: 'Ô tô' }[driver.vehicleType] || driver.vehicleType}` : ''}</small></span>
        <ShieldCheck size={17} className="driver-accent" />
      </Link>
      {children}
      {error && <p role="alert" className="driver-error">{error}</p>}
    </div>
  </header>;
}

export function DriverNav({ active }) {
  return <nav className="bottom-nav-safe driver-nav" aria-label="Điều hướng chính"><div>
    {[['/', 'Trang chủ', Home], ['/my-orders', 'Đơn của tôi', ClipboardList], ['/earnings', 'Thống kê', BarChart3], ['/profile', 'Thông tin cá nhân', User]].map(([to, label, Icon]) =>
      <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (active ? active === to : isActive) ? 'is-active' : ''}><Icon size={23} strokeWidth={2.3} /><span>{label}</span></NavLink>
    )}
  </div></nav>;
}

export function TetBanner({ compact = false, children }) {
  return <section className={`driver-tet-banner ${compact ? 'is-compact' : ''}`}>
    <img src="/assets/tet-driver-banner.png" alt="Hoa mai, hoa đào và đèn lồng ngày Tết" />
    {children || <div className="driver-tet-caption"><span><strong>Chúc Mừng Năm Mới</strong><small>Chúc bác tài năm mới vạn dặm bình an!</small></span><Gift size={24} /></div>}
  </section>;
}

export function OfflineCard({ onToggle, busy }) {
  return <section className="driver-card driver-offline">
    <span className="driver-empty-icon"><Power size={25} /></span>
    <h2>Bạn đang tạm nghỉ</h2>
    <p>Bật nhận đơn ngay để bắt đầu công việc. Hãy chắc chắn đã sẵn sàng cho mỗi chuyến giao.</p>
    <button className="driver-primary" onClick={onToggle} disabled={busy}><Power size={18} />{busy ? 'Đang cập nhật…' : 'Bật nhận đơn'}</button>
  </section>;
}
