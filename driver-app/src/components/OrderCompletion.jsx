import ShippingPayerBadge from './ShippingPayerBadge';
import { orderSettlement, supportsShippingPayer } from '../../../shared/orderSettlement.mjs';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Banknote, Gift, Home } from 'lucide-react';
import { money, orderCode, orderFee, orderBonus, orderSource } from '../utils/orderPresentation';

export default function OrderCompletion({ order, onViewDetail, onBack }) {
  const settlement = orderSettlement(order);
  return <div className="driver-redesign driver-completion">
    <header className="driver-detail-header safe-pt"><button onClick={onBack} className="driver-icon-button" aria-label="Quay lại"><ArrowLeft size={20} /></button><div><h1>Xác nhận giao hàng</h1><small>#{orderCode(order)} · {orderSource(order)}</small></div><span className="driver-badge status-completed">Đã hoàn thành</span></header>
    <main className="driver-content">
      <section className="driver-card driver-success"><span className="driver-success-icon"><CheckCircle2 size={34} /></span><h2>{order.serviceType === 'DAT_XE' ? 'Hoàn thành chuyến đi!' : 'Giao hàng thành công!'}</h2><p>Đã hoàn thành đơn{order.receiverName ? <> cho <strong>{order.receiverName}</strong></> : ''}{order.deliveryAddress ? ` tại ${order.deliveryAddress}` : ''}{order.deliveredAt ? ` lúc ${new Date(order.deliveredAt).toLocaleString('vi-VN')}` : ''}.</p><span className="driver-wish"><Gift size={15} />Chúc bác tài năm mới vạn dặm bình an!</span></section>
      <section className="driver-card"><div className="driver-section-heading"><h2>Thông tin bàn giao</h2><span className="driver-success-text">Đã hoàn thành</span></div><div className="driver-handover"><span className="driver-success-icon small"><Banknote size={22} /></span><div><strong>{order.serviceType === 'ALOFOOD' ? 'Tiền đồ ăn' : 'Tiền hàng / COD'}</strong><small>{settlement.goodsAmount > 0 ? 'Theo thông tin đơn hàng' : 'Đơn không có tiền thu hộ'}</small></div><b>{money(settlement.goodsAmount)}</b></div><ShippingPayerBadge order={order} />{supportsShippingPayer(order) && <dl className="driver-receipt"><div><dt>{settlement.shopAmount < 0 ? 'Thu từ shop' : 'Ứng cho shop'}</dt><dd>{money(Math.abs(settlement.shopAmount))}</dd></div><div className="driver-receipt-total"><dt>{order.serviceType === 'DON_GHEP' ? 'Tổng thu các khách' : 'Tổng thu của khách'}</dt><dd>{money(settlement.customerAmount)}</dd></div></dl>}</section>
      <section className="driver-card"><h2>Thu nhập chuyến này</h2><dl className="driver-receipt"><div><dt>Phí giao nhận và phụ thu</dt><dd>{money(orderFee(order))}</dd></div>{order.adminBonus > 0 && <div><dt>Thưởng từ điều phối</dt><dd className="driver-accent">+{money(order.adminBonus)}</dd></div>}{order.kpiBonus > 0 && <div><dt>Thưởng mốc đơn</dt><dd className="driver-success-text">+{money(order.kpiBonus)}</dd></div>}<div className="driver-receipt-total"><dt>Tiền thưởng cộng vào ví</dt><dd>+{money(orderBonus(order))}</dd></div></dl><p className="driver-help">Phí giao nhận được đối soát riêng. Số tiền cộng ví ở trên chỉ gồm thưởng của đơn.</p></section>
      {order.deliveryProof?.count > 0 && <section className="driver-card"><h2>Ảnh xác nhận giao hàng</h2><p className="driver-help">Đã gửi {order.deliveryProof.count} ảnh cùng đơn. Ảnh tự hết hạn sau 3 ngày để bảo vệ dữ liệu.</p></section>}
      <div className="driver-completion-actions"><Link to="/" className="driver-primary"><Home size={17} />Hoàn tất &amp; Về Trang chủ</Link><button className="driver-secondary" onClick={onViewDetail}>Xem lại chi tiết đơn</button></div>
    </main>
  </div>;
}
