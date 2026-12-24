const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateParcel, validateParcelConfig } = require('../utils/parcelPricing');
const rules = [{id:'small',label:'Nhỏ',lengthCm:50,widthCm:30,heightCm:30,weightKg:10,fee:12000},{id:'large',label:'Lớn',lengthCm:100,widthCm:60,heightCm:60,weightKg:30,fee:25000}];
test('exclusive category, server-fixed fee and preserved goods description', () => {
  for (const kind of ['CAKE','FLOWERS']) assert.equal(calculateParcel({kind,bulkyFee:999999}).bulkyFee,5000);
  for (const kind of [['CAKE','FLOWERS'],'CAKE,FLOWERS','OTHER']) assert.throws(()=>calculateParcel({kind}), /chỉ chọn/);
  assert.throws(()=>calculateParcel([]));
  assert.equal(calculateParcel({description:'Sách',bulkyFee:999999}).description,'Sách');
  assert.equal(calculateParcel({bulkyFee:999999}).bulkyFee,0);
});
test('bulky first fitting admin rule, inclusive boundaries and no invented prices', () => {
  const dimensions={lengthCm:50,widthCm:30,heightCm:30,weightKg:10};
  assert.equal(calculateParcel({kind:'BULKY',dimensions},{rules}).bulkyFee,12000);
  assert.equal(calculateParcel({kind:'BULKY',dimensions:{...dimensions,weightKg:11}},{rules}).bulkyFee,25000);
  assert.throws(()=>calculateParcel({kind:'BULKY',dimensions}),e=>e.status===422);
  assert.throws(()=>calculateParcel({kind:'BULKY',dimensions:{...dimensions,lengthCm:101}},{rules}),e=>e.status===422);
  for(const weightKg of [0,-1,'',null,true,'NaN',Infinity]) assert.throws(()=>calculateParcel({kind:'BULKY',dimensions:{...dimensions,weightKg}},{rules}));
  for(const invalid of [null,{rules:[null]},{rules:[...rules,rules[0]]},{rules:[{...rules[0],fee:-1}]},{rules:[{...rules[0],fee:1.5}]}]) assert.throws(()=>validateParcelConfig(invalid));
});
test('parcel persists without touching COD and correct settlement for either payer', async () => {
  const Order=require('../models/Order'); const {orderSettlement}=await import('../../shared/orderSettlement.mjs');
  for (const feePaidBy of ['SENDER','RECEIVER']) {
    const order=new Order({customerName:'Test',customerPhone:'0900000000',serviceType:'GIAO_HANG',deliveryFee:20000,codAmount:100000,feePaidBy,packageDetails:calculateParcel({kind:'CAKE'})});
    await order.validate(); const result=orderSettlement(order);
    assert.equal(order.codAmount,100000); assert.equal(result.shippingFee,25000);
    assert.equal(result.shopAmount,feePaidBy==='SENDER'?75000:100000);
    assert.equal(result.customerAmount,feePaidBy==='SENDER'?100000:125000);
  }
});
