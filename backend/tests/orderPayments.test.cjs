const test = require('node:test');
const assert = require('node:assert/strict');
const Order = require('../models/Order');
const fixture = { customerName: 'Fixture', customerPhone: '0900000000', serviceType: 'DON_GHEP', deliveryFee: 999999, codAmount: 999999, batchedDeliveries: [{ codAmount: 100000, fee: 20000, extraSurcharge: 5000, feePaidBy: 'SENDER' }, { codAmount: 200000, fee: 30000, feePaidBy: 'RECEIVER' }] };
test('new and edited batch persists totals and individual payers without a database', async () => {
  const order = new Order(fixture);
  await order.validate();
  assert.equal(order.deliveryFee, 50000);
  assert.equal(order.extraSurcharge, 5000);
  assert.equal(order.codAmount, 300000);
  assert.deepEqual(order.batchedDeliveries.map(stop => stop.feePaidBy), ['SENDER', 'RECEIVER']);
  order.batchedDeliveries[0].fee = 40000;
  await order.validate();
  assert.equal(order.deliveryFee, 70000);
});
test('reject negative point fees and invalid payer', async () => {
  const order = new Order(fixture);
  order.batchedDeliveries[0].fee = -1000;
  order.batchedDeliveries[1].feePaidBy = 'INVALID';
  await assert.rejects(order.validate(), error => Boolean(error.errors['batchedDeliveries.0.fee'] && error.errors['batchedDeliveries.1.feePaidBy']));
});
test('status-only save does not recalculate historical batch totals', async () => {
  const order = Order.hydrate({ ...fixture, _id: '507f1f77bcf86cd799439011' });
  order.status = 'COMPLETED';
  await order.validate();
  assert.equal(order.deliveryFee, 999999);
});
