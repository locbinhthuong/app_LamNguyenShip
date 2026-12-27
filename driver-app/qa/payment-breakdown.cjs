const path = require('node:path');
const Module = require('node:module');
const { buildSync } = require('../node_modules/esbuild');
const source = `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import DriverCashBreakdown from './src/components/DriverCashBreakdown.jsx';
import OrderPaymentSummary from './src/components/OrderPaymentSummary.jsx';
for (const [kind, label] of [['CAKE','bánh kem'],['FLOWERS','bó hoa'],['BULKY','cồng kềnh']]) {
  for (const feePaidBy of ['RECEIVER','SENDER']) {
    const order = {serviceType:'GIAO_HANG',status:'PICKED_UP',deliveryFee:20000,extraSurcharge:5000,packageDetails:{kind,bulkyFee:5000},codAmount:100000,feePaidBy,voucher:{code:'SHIP10',discount:10000}};
    const html=renderToStaticMarkup(<DriverCashBreakdown order={order}/>);
    assert(html.includes('phụ phí '+label));
    assert(html.includes(feePaidBy==='RECEIVER'?'120.000':'80.000'));
    assert(html.includes('10.000'));
    assert(html.includes('bù ví khi hoàn thành'));
    const detail=renderToStaticMarkup(<OrderPaymentSummary order={order}/>);
    assert(detail.includes(label));assert(detail.includes(feePaidBy==='RECEIVER'?'120.000':'80.000'));
    for (const settled of [false,true]) {
      const completed=renderToStaticMarkup(<DriverCashBreakdown order={{...order,status:'COMPLETED',voucherCreditSettled:settled}}/>);
      assert(completed.includes(settled?'Đã bù vào ví':'Đang chờ bù vào ví'));
    }
    console.log('PASS driver cash',kind,feePaidBy);
  }
}
const zero=renderToStaticMarkup(<DriverCashBreakdown order={{serviceType:'GIAO_HANG',status:'PICKED_UP',deliveryFee:30000,codAmount:0,feePaidBy:'SENDER',voucher:{discount:10000}}}/>);
assert(zero.includes('Thu từ shop'));assert(zero.includes('20.000'));
console.log('PASS zero COD sender pays');
`;
const result=buildSync({stdin:{contents:source,resolveDir:path.resolve(__dirname,'..'),loader:'jsx'},bundle:true,platform:'node',format:'cjs',jsx:'automatic',write:false});
const mod=new Module(path.join(__dirname,'payment-render.cjs'),module);mod.filename=path.join(__dirname,'payment-render.cjs');mod.paths=module.paths;mod._compile(result.outputFiles[0].text,mod.filename);
