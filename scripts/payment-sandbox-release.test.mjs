import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const root='output/miniapp-payment-sandbox/miniapp';const configModule={exports:{}};vm.runInNewContext(fs.readFileSync(root+'/config.js','utf8'),{module:configModule});const config=configModule.exports;assert.equal(config.local,false);
const calls=[];const module={exports:{}};vm.runInNewContext(fs.readFileSync(root+'/utils/request.js','utf8'),{module,require:()=>config,wx:{request:r=>{calls.push(r.url);r.success({statusCode:200,data:{code:0,data:{}}});}}});
await module.exports.raw('/payments/catalog','GET',{});await module.exports.raw('/me','GET',{});assert.equal(calls[0],config.paymentBase+'/payments/catalog');assert.equal(calls[1],config.apiBase+'/me');
let page;let paid=0;vm.runInNewContext(fs.readFileSync(root+'/pages/shop/index.js','utf8'),{require:name=>name.endsWith('payment')?{preparePayment:async()=>{}}:{page:d=>page=d,request:async()=>({confirmed:true})},wx:{requestVirtualPayment:r=>{paid++;r.success({});},showToast:()=>{}}});
const context={reload:async()=>{}};const pay=env=>page.methods.pay.call(context,{orderId:'test',parameters:{signData:JSON.stringify({env,productId:'card_first',goodsPrice:100})}});
await assert.rejects(()=>pay(0));assert.equal(paid,0);await pay(1);assert.equal(paid,1);
console.log('PASS: real login, payment-only routing, non-payment routing unchanged, production payment rejected, sandbox accepted');

// Platform errors must remain inspectable even when the catalog reload fails.
let failurePage;const dialogs=[];let refreshes=0;
vm.runInNewContext(fs.readFileSync(root+'/pages/shop/index.js','utf8'),{require:name=>name.endsWith('payment')?{preparePayment:async()=>{}}:{page:d=>failurePage=d,request:async()=>{refreshes++;}},wx:{requestVirtualPayment:r=>r.fail({errCode:1001,errMsg:'requestVirtualPayment:fail TEST_REASON'}),showModal:d=>dialogs.push(d)}});
await failurePage.methods.pay.call({reload:async()=>{throw Error('offline');}},{parameters:{signData:JSON.stringify({env:1,productId:'card_first',goodsPrice:100})}});
assert.equal(dialogs.length,1);assert.match(dialogs[0].content,/1001/);assert.match(dialogs[0].content,/TEST_REASON/);assert.equal(refreshes,0);
let cancelPage;
vm.runInNewContext(fs.readFileSync(root+'/pages/shop/index.js','utf8'),{require:name=>name.endsWith('payment')?{}:{page:d=>cancelPage=d},wx:{requestVirtualPayment:r=>r.fail({errCode:-2,errMsg:'user stopped'}),showModal:()=>assert.fail('Cancel must not show error dialog')}});
await assert.rejects(()=>cancelPage.methods.pay.call({reload:async()=>{}},{parameters:{signData:JSON.stringify({env:1,productId:'card_first',goodsPrice:100})}}),e=>e.message.includes('已取消'));
console.log('PASS: original error survives offline reload; cancellation classified; failure never confirms payment');
// Unsupported clients must stop before session refresh, order creation or resume.
for(const platform of ['mac','macos','ios']){
 let blockedPage;let network=0;let launches=0;const notices=[];
 vm.runInNewContext(fs.readFileSync(root+'/pages/shop/index.js','utf8'),{require:name=>name.endsWith('payment')?{preparePayment:async()=>{network++;}}:{page:d=>blockedPage=d,request:async()=>{network++;}},wx:{getDeviceInfo:()=>({platform}),requestVirtualPayment:()=>{launches++;},showModal:d=>notices.push(d)}});
 const ctx={data:{enabled:true,paymentSandbox:true},...blockedPage.methods,act:fn=>fn()};
 await ctx.buy({currentTarget:{dataset:{id:'card_first'}}});await ctx.resume({currentTarget:{dataset:{id:'pending'}}});
 assert.equal(network,0);assert.equal(launches,0);assert.equal(notices.length,2);assert.match(notices[0].content,platform==='ios'?/苹果/:/Mac/);
}
console.log('PASS: Mac and iOS sandbox blocked before login, order creation and resume');
