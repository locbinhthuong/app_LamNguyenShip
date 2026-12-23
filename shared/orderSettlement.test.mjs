import test from 'node:test';
import assert from 'node:assert/strict';
import { orderSettlement, batchTotals, shippingPayerLabel } from './orderSettlement.mjs';

const base = { serviceType: 'GIAO_HANG', codAmount: 350000, deliveryFee: 30000 };
for (const payer of ['SENDER', 'RECEIVER']) {
  for (const cod of [0, 20000, 350000]) {
    test(`${payer}: COD ${cod}, ship 30000`, () => {
      const result = orderSettlement({ ...base, codAmount: String(cod), feePaidBy: payer, adminBonus: 7000, kpiBonus: 1000 });
      assert.equal(result.shopAmount, payer === 'SENDER' ? cod - 30000 : cod);
      assert.equal(result.customerAmount, payer === 'SENDER' ? cod : cod + 30000);
      assert.equal(result.customerAmount - result.shopAmount, 30000);
    });
  }
  test(`ALOFOOD ${payer} uses foodTotal, not COD`, () => {
    const result = orderSettlement({ ...base, serviceType: 'ALOFOOD', feePaidBy: payer, alofoodDetails: { foodTotal: 120000 } });
    assert.equal(result.goodsAmount, 120000);
    assert.equal(result.shopAmount, payer === 'SENDER' ? 90000 : 120000);
    assert.equal(result.customerAmount, payer === 'SENDER' ? 120000 : 150000);
  });
}
test('all separate surcharges counted once; rain already in base; bonuses excluded', () => {
  const result = orderSettlement({ ...base, deliveryFee: '35000', extraSurcharge: '5000', packageDetails: { bulkyFee: '10000' }, rideDetails: { surcharge: '2000' }, financialDetails: { surcharge: '3000' }, rainSurchargeAmount: 5000, adminBonus: 7000 });
  assert.equal(result.shippingFee, 55000);
  assert.equal(result.customerAmount, 405000);
});
test('mixed batch sums individual payers and ignores duplicate cached totals', () => {
  const batchedDeliveries = [{ codAmount: '100000', fee: '20000', extraSurcharge: '5000', feePaidBy: 'SENDER' }, { codAmount: 200000, fee: 30000, feePaidBy: 'RECEIVER' }];
  const order = { ...base, serviceType: 'DON_GHEP', batchedDeliveries };
  assert.deepEqual(batchTotals(batchedDeliveries), { codAmount: 300000, deliveryFee: 50000, extraSurcharge: 5000 });
  const result = orderSettlement(order);
  assert.equal(result.shopAmount, 275000);
  assert.equal(result.customerAmount, 330000);
  assert.equal(result.shippingFee, 55000);
  assert.equal(result.shopPaidShipping, 25000);
  assert.equal(result.customerPaidShipping, 30000);
  assert.equal(shippingPayerLabel(order), 'Ship theo từng điểm');
});
test('purchase estimates and legacy payer default', () => {
  const result = orderSettlement({ ...base, serviceType: 'MUA_HO', purchaseDetails: { estimatedTotal: 80000 } });
  assert.equal(result.customerAmount, 110000);
  assert.equal(shippingPayerLabel(base), 'Khách trả ship');
  assert.equal(shippingPayerLabel({ serviceType: 'DAT_XE' }), '');
});
