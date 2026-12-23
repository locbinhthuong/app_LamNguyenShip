import { shippingPayerLabel, orderSettlement } from '../../../shared/orderSettlement.mjs';

export default function ShippingPayerBadge({ order }) {
  const label = shippingPayerLabel(order);
  if (!label) return null;
  return <span className={`driver-payer-badge payer-${orderSettlement(order).feePaidBy.toLowerCase()}`}>{label}</span>;
}
