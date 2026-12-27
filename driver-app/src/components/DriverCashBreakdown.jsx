import { orderSettlement } from '../../../shared/orderSettlement.mjs';
import { money, parcelFeeLabel, voucherCreditLabel } from '../utils/orderPresentation';

export default function DriverCashBreakdown({ order }) {
  const cash = orderSettlement(order);
  return <div className="driver-cash-breakdown text-xs space-y-1 py-2" aria-label="Tiền cần thu và bù ví">
    {order.packageDetails?.bulkyFee > 0 && <p>Đã gồm phụ phí {parcelFeeLabel(order)}: <strong>{money(order.packageDetails.bulkyFee)}</strong></p>}
    {order.extraSurcharge > 0 && <p>Đã gồm phụ thu: {money(order.extraSurcharge)}</p>}
    {cash.shippingDiscount > 0 && <p>Voucher giảm phí ship: −{money(cash.shippingDiscount)}</p>}
    <p>Thu người nhận{order.serviceType === 'DON_GHEP' ? ' (tổng các điểm)' : ''}: <strong>{money(cash.customerAmount)}</strong></p>
    <p>{cash.shopAmount < 0 ? 'Thu từ shop' : 'Ứng cho shop'}: <strong>{money(Math.abs(cash.shopAmount))}</strong></p>
    {cash.platformSubsidy > 0 && <p className="text-green-700">{voucherCreditLabel(order)}: <strong>{money(order.status === 'CANCELLED' ? 0 : cash.platformSubsidy)}</strong></p>}
  </div>;
}
