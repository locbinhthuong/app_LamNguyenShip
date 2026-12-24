import React from 'react';
import { Bell, ChevronRight, MapPin, UserRound } from 'lucide-react';
import { getFullImageUrl } from '../services/api';

export default function HomeIdentity({ address, name, phone, avatar, shop, onLocation, onNotifications, extra }) {
  return <header className="home-header">
    <div className="home-location-row">
      <button type="button" className="home-location" onClick={onLocation}>
        <span className="ui-icon-disc"><MapPin size={20} /></span>
        <span className="home-location-text"><small>{shop ? 'Vị trí cửa hàng' : 'Vị trí của bạn'}</small><strong>{address}</strong></span>
        <ChevronRight size={16} />
      </button>
      <button type="button" className="home-notifications" aria-label="Thông báo" onClick={onNotifications}><Bell size={21} /></button>
    </div>
    <div className="home-identity">
      {avatar ? <img src={getFullImageUrl(avatar)} alt="" /> : <span className="home-avatar"><UserRound size={21} /></span>}
      <div><strong>{name || (shop ? 'Cửa hàng' : 'Khách hàng')}</strong><small>{phone || 'Chào mừng đến với AloShipp'}</small></div>
      {extra}
    </div>
  </header>;
}
