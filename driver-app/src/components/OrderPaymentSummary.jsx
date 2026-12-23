import { money, orderFee, orderStatus, serviceLabel } from '../utils/orderPresentation';

export default function OrderPaymentSummary({ order, onViewCompletion }) {
  const fee = orderFee(order);
  const senderPays = order.feePaidBy === 'SENDER';
  const isFood = order.serviceType === 'ALOFOOD';
  const hasSettlement = ['GIAO_HANG', 'ALOFOOD'].includes(order.serviceType);
  // Keep the existing settlement calculation, including transaction surcharges.
  const settlementFee = fee + Number(order.financialDetails?.surcharge || 0);
  const cod = Number(order.codAmount || 0);
  const foodTotal = Number(order.alofoodDetails?.foodTotal || 0);
  const shopAmount = isFood ? foodTotal : senderPays ? cod - settlementFee : cod;
  const customerAmount = isFood ? foodTotal + settlementFee : senderPays ? cod : cod + settlementFee;
  const batchAdvance = order.serviceType === 'DON_GHEP' ? (order.batchedDeliveries || []).reduce((total, stop) => {
    const pointFee = Number(stop.fee || 0) + Number(stop.extraSurcharge || 0);
    return total + Number(stop.codAmount || 0) - (stop.feePaidBy === 'SENDER' ? pointFee : 0);
  }, 0) : 0;

  let amountLabel = 'Thu hộ (COD)';
  let amount = money(cod);
  if (isFood) { amountLabel = 'Tiền đồ ăn (khách trả)'; amount = money(foodTotal); }
  if (order.serviceType === 'MUA_HO') { amountLabel = 'Giá trị hàng hóa (tạm ứng)'; amount = order.purchaseDetails?.estimatedTotal ? money(order.purchaseDetails.estimatedTotal) : 'Thỏa thuận'; }
  if (order.serviceType === 'DON_GHEP') { amountLabel = 'Tổng tiền ứng shop'; amount = money(batchAdvance); }
  const showAmount = !['DAT_XE', 'DIEU_PHOI'].includes(order.serviceType) || cod > 0;

  return <section className="driver-card driver-fee-summary" aria-label="Chi phí và thanh toán">
    <div className="driver-section-heading"><span className={`driver-badge status-${order.status.toLowerCase()}`}>{orderStatus[order.status] || order.status}</span><span>{serviceLabel(order)}</span></div>
    <dl className={showAmount ? '' : 'driver-fee-single'}>
      <div><dt>{order.serviceType === 'DAT_XE' ? 'Cước xe' : order.serviceType === 'DIEU_PHOI' ? 'Phí thợ' : 'Phí giao hàng'}</dt><dd>{fee > 0 ? money(fee) : 'Thỏa thuận'}</dd></div>
      {showAmount && <div><dt>{amountLabel}</dt><dd>{amount}</dd></div>}
    </dl>
    {!['DAT_XE', 'DIEU_PHOI', 'DON_GHEP'].includes(order.serviceType) && <p className="driver-help">{senderPays ? 'Shop trả phí giao hàng' : 'Khách trả phí giao hàng'}</p>}
    <ul className="driver-fee-notes">
      {order.serviceType === 'MUA_HO' && <li>Đã cộng phí mua hộ: 5.000 đ</li>}
      {order.packageDetails?.bulkyFee > 0 && <li>Đã cộng phí cồng kềnh: {money(order.packageDetails.bulkyFee)}</li>}
      {order.rideDetails?.surcharge > 0 && <li>Đã cộng phí phụ/lái hộ: {money(order.rideDetails.surcharge)}</li>}
      {order.extraSurcharge > 0 && <li>Đã cộng phụ thu thêm: {money(order.extraSurcharge)}</li>}
      {hasSettlement && order.financialDetails?.surcharge > 0 && <li>Phụ phí giao dịch trong số tiền đối soát: {money(order.financialDetails.surcharge)}</li>}
    </ul>
    {(order.adminBonus > 0 || order.kpiBonus > 0) && <div className="driver-payment-bonuses">
      {order.adminBonus > 0 && <p><span>Thưởng độc quyền</span><strong>+{money(order.adminBonus)}</strong></p>}
      {order.kpiBonus > 0 && <p><span>{order.isExpectedKpi ? 'Thưởng KPI dự kiến nếu hoàn thành' : 'Thưởng hiệu suất đơn hàng'}</span><strong>+{money(order.kpiBonus)}</strong></p>}
    </div>}
    {hasSettlement && <div className="driver-payment-settlement">
      <div><span>{isFood ? 'Tài xế cần ứng cho quán' : shopAmount > 0 ? 'Tài xế ứng cho shop' : shopAmount < 0 ? 'Tài xế thu từ shop' : 'Không ứng/thu ở shop'}</span><strong>{money(Math.abs(shopAmount))}</strong></div>
      <div className="driver-customer-total"><span>Tổng thu của khách<small>{isFood ? 'Tiền đồ ăn + phí ship' : senderPays ? 'Chỉ thu COD, shop đã trả ship' : 'Tiền ship + COD'}</small></span><strong>{money(customerAmount)}</strong></div>
    </div>}
    {order.status === 'COMPLETED' && <button className="driver-secondary w-full mt-3" onClick={onViewCompletion}>Xem xác nhận hoàn thành</button>}
  </section>;
}
