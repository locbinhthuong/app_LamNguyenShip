import React from 'react';
import { ChevronRight, MapPin } from 'lucide-react';
import NotificationBell from './NotificationBell';
import {getFullImageUrl} from '../services/api';

export default function HomeIdentity({ address, name, avatar, shop, onLocation, extra }) {
  return <header className="home-header">
    <div className="customer-identity-row"><img className="customer-brand-logo" src="/logoALOSHIPP.png" alt="AloShipp"/><div className="customer-identity-account">{avatar?<img src={getFullImageUrl(avatar)} alt="" onError={e=>{e.currentTarget.style.display='none'}}/>:<span aria-hidden="true">{(name||'A').trim().slice(0,1)}</span>}<strong>{name||'Chào bạn'}</strong></div><NotificationBell shop={shop}/></div>
    <div className="home-location-row">
      <button type="button" className="home-location" onClick={onLocation}>
        <span className="ui-icon-disc"><MapPin size={20} /></span>
        <span className="home-location-text"><small>{shop ? 'Vị trí cửa hàng' : 'Vị trí của bạn'}</small><strong>{address}</strong></span>
        <ChevronRight size={16} />
      </button>
    </div>
    {extra && <div className="home-location-extra">{extra}</div>}
  </header>;
}
