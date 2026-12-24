const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
test('background notification click navigates existing window and rejects external URLs',async()=>{
 let click,importsAfterClick=false,navigated,focused=0,opened;
 const context={self:{location:{origin:'https://aloshipp.com'},addEventListener:(name,fn)=>{if(name==='notificationclick')click=fn}},URL,console,importScripts:()=>{importsAfterClick=!!click},firebase:{initializeApp(){},messaging:()=>({onBackgroundMessage(){}})},clients:{matchAll:async()=>[{url:'https://aloshipp.com/',navigate:async url=>{navigated=url},focus:()=>focused++}],openWindow:async url=>{opened=url}}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/firebase-messaging-sw.js'),'utf8'),context);
 const invoke=async data=>{let promise;click({notification:{data,close(){}},stopImmediatePropagation(){},waitUntil:p=>promise=p});await promise};
 assert(importsAfterClick);await invoke({FCM_MSG:{data:{url:'/customer/order/123'}}});assert.equal(navigated,'https://aloshipp.com/customer/order/123');assert.equal(focused,1);
 await invoke({url:'https://external.test/'});assert.equal(navigated,'https://aloshipp.com/customer/notifications');
 await invoke({url:'http://['});assert.equal(navigated,'https://aloshipp.com/customer/notifications');
 context.clients.matchAll=async()=>[];await invoke({url:'/shop/notifications?announcement=abc'});assert.equal(opened,'https://aloshipp.com/shop/notifications?announcement=abc');
});
