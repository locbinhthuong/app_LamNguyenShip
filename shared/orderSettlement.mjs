// Cash settlement only. Driver bonuses and platform commission are separate.
const number = value => Number(value || 0);
export const supportsShippingPayer = order => !['DAT_XE', 'DIEU_PHOI'].includes(order.serviceType);

export function settleAmount(goodsAmount, shippingFee, feePaidBy = 'RECEIVER', discount = 0) {
  const goods = number(goodsAmount);
  const gross = number(shippingFee);
  const shippingDiscount = Math.min(Math.max(0, number(discount)), Math.max(0, gross));
  const fee = gross - shippingDiscount;
  const senderPays = feePaidBy === 'SENDER';
  return {
    goodsAmount: goods, shippingFee: fee, grossShippingFee: gross, shippingDiscount, platformSubsidy: shippingDiscount, feePaidBy,
    shopAmount: goods - (senderPays ? fee : 0),
    customerAmount: goods + (senderPays ? 0 : fee),
    shopPaidShipping: senderPays ? fee : 0,
    customerPaidShipping: senderPays ? 0 : fee,
  };
}

export function stopSettlement(stop, discount = 0) {
  return settleAmount(stop.codAmount, number(stop.fee) + number(stop.extraSurcharge), stop.feePaidBy, discount);
}

export function batchTotals(stops = []) {
  return stops.reduce((total, stop) => ({
    codAmount: total.codAmount + number(stop.codAmount),
    deliveryFee: total.deliveryFee + number(stop.fee),
    extraSurcharge: total.extraSurcharge + number(stop.extraSurcharge),
  }), { codAmount: 0, deliveryFee: 0, extraSurcharge: 0 });
}

export function orderSettlement(order) {
  if (order.serviceType === 'DON_GHEP' && order.batchedDeliveries?.length) {
    let remaining = Math.max(0, number(order.voucher?.discount));
    const stops = order.batchedDeliveries.map(stop => {
      const discount = Math.min(remaining, Math.max(0,number(stop.fee)));
      remaining -= discount; return stopSettlement(stop, discount);
    });
    const result = stops.reduce((total, stop) => {
      for (const key of ['goodsAmount', 'shippingFee', 'grossShippingFee', 'shippingDiscount', 'platformSubsidy', 'shopAmount', 'customerAmount', 'shopPaidShipping', 'customerPaidShipping']) total[key] += stop[key];
      return total;
    }, { goodsAmount: 0, shippingFee: 0, grossShippingFee: 0, shippingDiscount: 0, platformSubsidy: 0, shopAmount: 0, customerAmount: 0, shopPaidShipping: 0, customerPaidShipping: 0 });
    const payers = new Set(stops.map(stop => stop.feePaidBy));
    return { ...result, feePaidBy: payers.size === 1 ? stops[0].feePaidBy : 'MIXED', stops };
  }
  // Rain and purchase service fees are already included in deliveryFee.
  const fee = number(order.deliveryFee) + number(order.packageDetails?.bulkyFee)
    + number(order.rideDetails?.surcharge) + number(order.extraSurcharge)
    + number(order.financialDetails?.surcharge);
  const goods = order.serviceType === 'ALOFOOD' ? order.alofoodDetails?.foodTotal
    : order.serviceType === 'MUA_HO' ? (order.purchaseDetails?.estimatedTotal || order.codAmount) : order.codAmount;
  return settleAmount(goods, fee, order.feePaidBy, order.voucher?.discount);
}

export function shippingPayerLabel(order) {
  if (!supportsShippingPayer(order)) return '';
  const payer = orderSettlement(order).feePaidBy;
  return payer === 'MIXED' ? 'Ship theo từng điểm' : payer === 'SENDER' ? 'Shop trả ship' : 'Khách trả ship';
}
