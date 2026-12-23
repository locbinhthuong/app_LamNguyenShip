import { Link } from 'react-router-dom';
import { Store, MapPin } from 'lucide-react';
import { money, orderCode, orderFee, orderStatus, orderSource, serviceLabel } from '../utils/orderPresentation';

export default function DriverOrderSummary({ order, from = '/my-orders' }) {
  return <article className="driver-card driver-order-summary">
    <div className="driver-order-top"><span className="driver-order-code">#{orderCode(order)}</span><span className={`driver-badge status-${order.status?.toLowerCase()}`}>{orderStatus[order.status] || order.status}</span></div>
    <p className="driver-order-meta">{orderSource(order)} · {serviceLabel(order)}</p>
    <p className="driver-address"><Store size={16} /><span>{order.pickupAddress || 'Chưa có điểm lấy'}</span></p>
    {order.serviceType !== 'DIEU_PHOI' && <p className="driver-address is-destination"><MapPin size={17} /><span>{order.receiverName && `${order.receiverName} · `}{order.deliveryAddress || (order.batchedDeliveries?.length ? `${order.batchedDeliveries.length} điểm giao` : 'Chưa có điểm giao')}</span></p>}
    {['COMPLETED', 'CANCELLED'].includes(order.status) && <p className="driver-order-meta">{new Date(order.deliveredAt || order.updatedAt || order.createdAt).toLocaleString('vi-VN')}</p>}
    {!['DON_GHEP', 'DAT_XE', 'DIEU_PHOI'].includes(order.serviceType) && <p className="driver-order-meta">{order.feePaidBy === 'SENDER' ? 'Shop trả ship' : 'Khách trả ship'}</p>}
    {order.packageDetails?.bulkyFee > 0 && <p className="driver-order-meta">Đã cộng phí cồng kềnh: {money(order.packageDetails.bulkyFee)}</p>}
    <div className="driver-order-bottom"><div><strong>{orderFee(order) > 0 ? money(orderFee(order)) : 'Thỏa thuận'}</strong><small>{Number(order.codAmount) > 0 ? `COD ${money(order.codAmount)}` : 'Không thu hộ COD'}</small></div><Link className="driver-primary" to={`/order/${order._id}`} state={{ from }}>Xem chi tiết</Link></div>
  </article>;
}
