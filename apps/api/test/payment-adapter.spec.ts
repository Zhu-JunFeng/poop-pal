jest.mock('../src/config',()=>({config:{JWT_SECRET:'unit-test-secret-do-not-use-live',WX_MOCK:'true',APP_ENV:'local',WX_APPID:'unit-app'}}));
import {sealSession,unsealSession,paySignature,verifyPush,paymentConfig} from '../src/payment-adapter';import {createCipheriv,createHash,createHmac} from 'node:crypto';
function fixture(appId='unit-app'){const key=Buffer.alloc(32,7),message=Buffer.from(JSON.stringify({Event:'debug_demo'})),length=Buffer.alloc(4);length.writeUInt32BE(message.length);const body=Buffer.concat([Buffer.alloc(16,1),length,message,Buffer.from(appId)]),pad=32-body.length%32,cipher=createCipheriv('aes-256-cbc',key,key.subarray(0,16));cipher.setAutoPadding(false);const Encrypt=Buffer.concat([cipher.update(Buffer.concat([body,Buffer.alloc(pad,pad)])),cipher.final()]).toString('base64'),timestamp='1794400000',nonce='unit-nonce',pushToken='unit-token';const msg_signature=createHash('sha1').update([pushToken,timestamp,nonce,Encrypt].sort().join('')).digest('hex');return {query:{timestamp,nonce,msg_signature},body:{Encrypt},credentials:{pushToken,aesKey:key.toString('base64').slice(0,-1),appId:'unit-app'},now:Number(timestamp)*1000};}
test('session encryption authenticates and conceals session key',()=>{const encrypted=sealSession('unit-session');expect(encrypted).not.toContain('unit-session');expect(unsealSession(encrypted)).toBe('unit-session');const bytes=Buffer.from(encrypted,'base64');bytes[15]^=1;expect(()=>unsealSession(bytes.toString('base64'))).toThrow();});
test('payment signature covers exact body bytes',()=>{const body='{"price":1200}';expect(paySignature('requestVirtualPayment',body,'key')).toBe(createHmac('sha256','key').update('requestVirtualPayment&'+body).digest('hex'));expect(paySignature('requestVirtualPayment',body,'key')).not.toBe(paySignature('requestVirtualPayment',body+' ','key'));});
test('AES message verifies application, signature and freshness',()=>{const f=fixture();expect(verifyPush(f.query,f.body,f.credentials,f.now)).toEqual({Event:'debug_demo'});expect(()=>verifyPush({...f.query,msg_signature:'0'.repeat(40)},f.body,f.credentials,f.now)).toThrow();expect(()=>verifyPush(f.query,f.body,f.credentials,f.now+300001)).toThrow();const foreign=fixture('other-app');expect(()=>verifyPush(foreign.query,foreign.body,foreign.credentials,foreign.now)).toThrow();});
test('local WeChat mock cannot enable real payment',()=>{process.env.PAYMENT_ENABLED='true';process.env.PAYMENT_CONTRACT_VERIFIED='true';expect(paymentConfig().enabled).toBe(false);delete process.env.PAYMENT_ENABLED;delete process.env.PAYMENT_CONTRACT_VERIFIED;});

import {PaymentAdapter} from '../src/payment-adapter';import {config} from '../src/config';import type {Db} from '../src/db';import type {Wechat} from '../src/wechat';import type {Order} from '@prisma/client';
test('query receipt requires matched amount, environment and paid state',async()=>{const saved={...process.env},mock=config.WX_MOCK;try{config.WX_MOCK='false';Object.assign(process.env,{PAYMENT_ENABLED:'true',PAYMENT_CONTRACT_VERIFIED:'true',WX_PAY_OFFER_ID:'unit-offer',WX_PAY_APP_KEY:'unit-key',WX_PAY_PUSH_TOKEN:'unit-token',WX_PAY_ENCODING_AES_KEY:Buffer.alloc(32,7).toString('base64').slice(0,-1),WX_PAY_ENV:'1'});const order={outTradeNo:'unit-order',environment:1,amountFen:1200} as Order;let state={order_id:'unit-order',wx_order_id:'unit-platform',order_fee:1200,status:2,order_type:0,paid_time:1794400000,left_fee:1200,env_type:2};const wx={token:async()=> 'unit-token',json:jest.fn(async()=>({errcode:0,order:state}))};const adapter=new PaymentAdapter({} as Db,wx as unknown as Wechat);expect((await adapter.query(order,'unit-user',new Date(1794400001000)))?.status).toBe('paid');state={...state,status:3};expect(await adapter.query(order,'unit-user',new Date(1794400001000))).toBeNull();state={...state,status:2,order_fee:1};await expect(adapter.query(order,'unit-user',new Date(1794400001000))).rejects.toThrow();state={...state,order_fee:1200,env_type:1};await expect(adapter.query(order,'unit-user',new Date(1794400001000))).rejects.toThrow();}finally{config.WX_MOCK=mock;for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];Object.assign(process.env,saved);}});

test('refund query only accepts user-side completion with matched refund identity',async()=>{let state={order_id:'refund-id',wx_order_id:'wx-refund',order_type:1,status:5,refund_fee:1200,env_type:2,paid_time:1794400000};const wx={token:async()=> 'fixture',json:jest.fn(async()=>({errcode:0,order:state}))};const adapter=new PaymentAdapter({} as Db,wx as unknown as Wechat);adapter.ready=()=>({enabled:true,offerId:'fixture',appKey:'fixture',pushToken:'fixture',aesKey:'fixture',environment:1});const order={environment:1,amountFen:1200} as Order,request={id:'refund-id',providerId:'wx-refund'} as import('@prisma/client').RefundRequest;expect((await adapter.queryRefund(order,request,'user')).status).toBe('pending');state.status=8;expect((await adapter.queryRefund(order,request,'user')).status).toBe('succeeded');state.refund_fee=1;await expect(adapter.queryRefund(order,request,'user')).rejects.toThrow();state.refund_fee=1200;state.order_id='other';await expect(adapter.queryRefund(order,request,'user')).rejects.toThrow();});

import {refreshPaymentSession} from '../src/payment-adapter';
test('payment session verifies current account and propagates WeChat failures',async()=>{
 const wx={login:jest.fn(async()=> 'owner')};
 await expect(refreshPaymentSession(wx,'owner',{code:'fresh-code'})).resolves.toEqual({ready:true});
 await expect(refreshPaymentSession(wx,'other',{code:'fresh-code'})).rejects.toThrow();
 expect(wx.login).toHaveBeenCalledWith('fresh-code');
 await expect(refreshPaymentSession(wx,'owner',{code:''})).rejects.toThrow();
 wx.login.mockRejectedValueOnce(new Error('timeout'));
 await expect(refreshPaymentSession(wx,'owner',{code:'fresh-code'})).rejects.toThrow('timeout');
});
test('incomplete or invalid configuration never advertises purchases',()=>{
 const saved={...process.env},mock=config.WX_MOCK;
 try{
 config.WX_MOCK='false';Object.assign(process.env,{PAYMENT_ENABLED:'true',PAYMENT_CONTRACT_VERIFIED:'true',WX_PAY_OFFER_ID:'offer',WX_PAY_APP_KEY:'key',WX_PAY_PUSH_TOKEN:'token',WX_PAY_ENCODING_AES_KEY:Buffer.alloc(32,7).toString('base64').slice(0,-1),WX_PAY_ENV:'1'});
 expect(paymentConfig().enabled).toBe(true);
 process.env.WX_PAY_APP_KEY='';expect(paymentConfig().enabled).toBe(false);
 process.env.WX_PAY_APP_KEY='key';process.env.WX_PAY_ENV='bad';expect(paymentConfig().enabled).toBe(false);
 process.env.WX_PAY_ENV='1';process.env.WX_PAY_ENCODING_AES_KEY='bad';expect(paymentConfig().enabled).toBe(false);
 }finally{config.WX_MOCK=mock;for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];Object.assign(process.env,saved);}
});
test('parameters sign the immutable order snapshot using the current encrypted session',async()=>{
 const db={redis:{get:jest.fn(async()=>sealSession('fresh-session'))}};
 const adapter=new PaymentAdapter(db as unknown as Db,{} as Wechat);
 adapter.ready=()=>({enabled:true,offerId:'offer',appKey:'key',pushToken:'token',aesKey:'aes',environment:1});
 const order={id:'id',status:'created',environment:1,productId:'card_first',amountFen:100,outTradeNo:'tt-order'} as Order;
 const p=await adapter.parameters(order,'owner');
 expect(JSON.parse(p.signData)).toEqual({offerId:'offer',buyQuantity:1,env:1,currencyType:'CNY',productId:'card_first',goodsPrice:100,outTradeNo:'tt-order',attach:'id'});
 expect(p.mode).toBe('short_series_goods');
 expect(p.paySig).toBe(paySignature('requestVirtualPayment',p.signData,'key'));
 expect(p.signature).toBe(createHmac('sha256','fresh-session').update(p.signData).digest('hex'));
 await expect(adapter.parameters({...order,environment:0},'owner')).rejects.toThrow();
 await expect(adapter.parameters({...order,status:'delivered'},'owner')).rejects.toThrow();
});
