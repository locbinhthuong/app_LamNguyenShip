import { Store, MapPin, Phone, Navigation } from 'lucide-react';
import { mapsUrl, money } from '../utils/orderPresentation';
import { stopSettlement, orderSettlement } from '../../../shared/orderSettlement.mjs';

function Stop({ title, name, address, coordinates, phone, secondaryPhone, secondaryLabel = 'Số phụ', delivery = false, note, settlement }) {
  const { shippingFee: shipFee, goodsAmount: cod, shopAmount: shopAdvance, customerAmount } = settlement?.cashSettlement || stopSettlement(settlement || {});
  const senderPays = settlement?.feePaidBy === 'SENDER';
  return <section className={`driver-card driver-stop ${delivery ? 'is-delivery' : ''}`}>
    <div className="driver-stop-header">{delivery ? <MapPin size={20} /> : <Store size={20} />}<div><small>{title}</small>{name && <h2>{name}</h2>}<p>{address || 'Chưa có địa chỉ'}</p></div></div>
    {note && <p className="driver-stop-note">{note}</p>}
    {settlement && <dl className="driver-stop-settlement"><div><dt>Thu hộ (COD)</dt><dd>{money(cod)}</dd></div><div><dt>{senderPays ? 'Shop trả ship' : 'Khách trả ship'}</dt><dd>{money(shipFee)}</dd></div>{shopAdvance !== 0 && <div><dt>{shopAdvance > 0 ? 'Ứng cho shop' : 'Nhận từ shop'}</dt><dd>{money(Math.abs(shopAdvance))}</dd></div>}<div><dt>Khách cần trả</dt><dd>{money(customerAmount)}</dd></div></dl>}
    <div className="driver-stop-actions">{phone ? <a className="driver-secondary driver-stop-phone" href={`tel:${phone}`} aria-label={delivery ? 'Gọi khách' : 'Gọi điểm lấy'}><Phone size={15} /><span>{delivery ? 'Gọi khách' : 'Gọi điểm lấy'}<small>{phone}</small></span></a> : <button disabled className="driver-secondary">Chưa có SĐT</button>}{address || coordinates?.lat ? <a className="driver-secondary driver-accent" href={mapsUrl(address, coordinates)} target="_blank" rel="noopener noreferrer"><Navigation size={15} />Chỉ đường</a> : <button disabled className="driver-secondary">Chưa có vị trí</button>}</div>
    {secondaryPhone && secondaryPhone !== phone && <a className="driver-secondary w-full mt-2" href={`tel:${secondaryPhone}`}><Phone size={15} />{secondaryLabel}: {secondaryPhone}</a>}
  </section>;
}

export default function OrderStops({ order }) {
  const pickupPhone = order.senderPhone || order.pickupPhone || (!order.createdBy || order.serviceType === 'DAT_XE' ? order.customerPhone : '');
  const deliveryPhone = order.serviceType === 'MUA_HO' ? order.receiverPhone || order.senderPhone || order.pickupPhone || order.customerPhone : order.receiverPhone || (order.createdBy ? order.customerPhone : '');
  return <>
    <Stop title={order.serviceType === 'DAT_XE' ? 'Điểm đón khách' : order.serviceType === 'DIEU_PHOI' ? 'Điểm gặp mặt / giao dịch' : 'Điểm lấy hàng'} name={order.senderName} address={order.pickupAddress} coordinates={order.pickupCoordinates} phone={pickupPhone} secondaryPhone={order.serviceType === 'DIEU_PHOI' ? order.customerPhone : null} secondaryLabel="Liên hệ khách" />
    {order.serviceType === 'DON_GHEP' ? order.batchedDeliveries?.map((stop, index) => <Stop key={stop._id || index} title={`Điểm giao hàng ${index + 1}`} name={stop.receiverName} address={stop.deliveryAddress} coordinates={stop.deliveryCoordinates} phone={stop.receiverPhone} secondaryPhone={stop.receiverPhone2} delivery note={stop.note} settlement={{...stop,cashSettlement:orderSettlement(order).stops[index]}} />) : order.serviceType !== 'DIEU_PHOI' && <Stop title={order.serviceType === 'DAT_XE' ? 'Điểm trả khách' : 'Điểm giao hàng'} name={order.receiverName} address={order.deliveryAddress} coordinates={order.deliveryCoordinates} phone={deliveryPhone} secondaryPhone={order.receiverPhone2} delivery />}
  </>;
}
