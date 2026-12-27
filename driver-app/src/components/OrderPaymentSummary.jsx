import { money, parcelFeeLabel, voucherCreditLabel, orderFee, orderStatus, serviceLabel } from '../utils/orderPresentation';
import { orderSettlement, supportsShippingPayer } from '../../../shared/orderSettlement.mjs';
import ShippingPayerBadge from './ShippingPayerBadge';

export default function OrderPaymentSummary({ order, onViewCompletion }) {
  const fee = orderFee(order);
  const settlement = orderSettlement(order);
  const senderPays = settlement.feePaidBy === 'SENDER';
  const isFood = order.serviceType === 'ALOFOOD';
  const hasSettlement = supportsShippingPayer(order);
  const cod = Number(order.codAmount || 0);
  const foodTotal = Number(order.alofoodDetails?.foodTotal || 0);
  const { shopAmount, customerAmount } = settlement;

  let amountLabel = 'Thu hộ (COD)';
  let amount = money(cod);
  if (isFood) { amountLabel = 'Tiền đồ ăn (khách trả)'; amount = money(foodTotal); }
  if (order.serviceType === 'MUA_HO') { amountLabel = 'Giá trị hàng hóa (tạm ứng)'; amount = order.purchaseDetails?.estimatedTotal ? money(order.purchaseDetails.estimatedTotal) : 'Thỏa thuận'; }
  if (order.serviceType === 'DON_GHEP') { amountLabel = 'Tổng tiền hàng (COD)'; amount = money(settlement.goodsAmount); }
  const showAmount = !['DAT_XE', 'DIEU_PHOI'].includes(order.serviceType) || cod > 0;

  return <section className="driver-card driver-fee-summary" aria-label="Chi phí và thanh toán">
    <div className="driver-section-heading"><span className={`driver-badge status-${order.status.toLowerCase()}`}>{orderStatus[order.status] || order.status}</span><span>{serviceLabel(order)}</span></div>
    <dl className={showAmount ? '' : 'driver-fee-single'}>
      <div><dt>{order.serviceType === 'DAT_XE' ? 'Cước xe' : order.serviceType === 'DIEU_PHOI' ? 'Phí thợ' : 'Cước trước giảm (gồm phụ phí)'}</dt><dd>{fee > 0 ? money(fee) : 'Thỏa thuận'}</dd></div>
      {showAmount && <div><dt>{amountLabel}</dt><dd>{amount}</dd></div>}
    </dl>
    <ShippingPayerBadge order={order} />
    {settlement.shippingDiscount > 0 && <div className="driver-payment-bonuses"><p><span>Voucher {order.voucher.code}, giảm tiền thu</span><strong>−{money(settlement.shippingDiscount)}</strong></p><p><span>{voucherCreditLabel(order)}</span><strong>+{money(order.status === 'CANCELLED' ? 0 : settlement.platformSubsidy)}</strong></p></div>}
    {!hasSettlement && settlement.shippingDiscount > 0 && <p className="driver-customer-total">Cước khách trả sau voucher: {money(settlement.shippingFee)}</p>}
    <ul className="driver-fee-notes">
      {order.serviceType === 'MUA_HO' && <li>Đã cộng phí mua hộ: 5.000 đ</li>}
      {order.packageDetails?.bulkyFee > 0 && <li>Đã cộng phụ phí {parcelFeeLabel(order)}: {money(order.packageDetails.bulkyFee)}</li>}
      {order.rideDetails?.surcharge > 0 && <li>Đã cộng phí phụ/lái hộ: {money(order.rideDetails.surcharge)}</li>}
      {order.extraSurcharge > 0 && <li>Đã cộng phụ thu thêm: {money(order.extraSurcharge)}</li>}
      {order.financialDetails?.surcharge > 0 && <li>Đã cộng phụ phí giao dịch: {money(order.financialDetails.surcharge)}</li>}
    </ul>
    {(order.adminBonus > 0 || order.kpiBonus > 0) && <div className="driver-payment-bonuses">
      {order.adminBonus > 0 && <p><span>Thưởng độc quyền</span><strong>+{money(order.adminBonus)}</strong></p>}
      {order.kpiBonus > 0 && <p><span>{order.isExpectedKpi ? 'Thưởng KPI dự kiến nếu hoàn thành' : 'Thưởng hiệu suất đơn hàng'}</span><strong>+{money(order.kpiBonus)}</strong></p>}
    </div>}
    {hasSettlement && <div className="driver-payment-settlement">
      <div><span>{shopAmount > 0 ? 'Tài xế ứng cho shop' : shopAmount < 0 ? 'Tài xế thu từ shop' : 'Không ứng/thu ở shop'}</span><strong>{money(Math.abs(shopAmount))}</strong></div>
      <div className="driver-customer-total"><span>{order.serviceType === 'DON_GHEP' ? 'Tổng thu các khách' : 'Tổng thu của khách'}<small>{settlement.feePaidBy === 'MIXED' ? 'Theo người trả ship ở từng điểm' : senderPays ? 'Chỉ thu tiền hàng, shop chịu phí ship' : isFood ? 'Tiền đồ ăn + phí ship' : 'Tiền hàng + phí ship'}</small></span><strong>{money(customerAmount)}</strong></div>
      {order.serviceType === 'MUA_HO' && <p className="driver-help">Tạm tính theo giá trị hàng trên đơn; đối chiếu giá mua thực tế trước khi thu.</p>}
    </div>}
    {order.status === 'COMPLETED' && <button className="driver-secondary w-full mt-3" onClick={onViewCompletion}>Xem xác nhận hoàn thành</button>}
  </section>;
}
