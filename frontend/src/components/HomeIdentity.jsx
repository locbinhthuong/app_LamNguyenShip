import React from 'react';
import { ChevronRight, MapPin } from 'lucide-react';

export default function HomeIdentity({ address, shop, onLocation, extra }) {
  return <header className="home-header">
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
