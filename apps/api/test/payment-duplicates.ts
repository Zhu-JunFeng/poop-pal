import assert from 'node:assert/strict';
import {Prisma} from '@prisma/client';
import {Db} from '../src/db';
import {Payments,PaymentReceipt} from '../src/payments';

export async function paymentDuplicates(db:Db,now:Date,run:string){
 const payments=new Payments(),user=await db.user.create({data:{openid:'duplicate:'+run,inviteCode:'dup'+run}});
 await db.entitlement.create({data:{userId:user.id,productId:'vip_month',sourceKey:'fixture:duplicate:'+run,expireAt:new Date(+now+86400000)}});
 const attempts=await Promise.allSettled(['skin_char_01','skin_char_01_vip'].map(productId=>db.$transaction(transaction=>payments.create(transaction,user,{productId},now,1),{timeout:20000})));
 assert.equal(attempts.filter(attempt=>attempt.status==='fulfilled').length,1);
 assert.equal(await db.order.count({where:{userId:user.id}}),1);
 const order=await db.order.findFirstOrThrow({where:{userId:user.id}});
 assert.equal((await db.$transaction(transaction=>payments.resume(transaction,user,order.id,now))).id,order.id);
 await assert.rejects(db.$transaction(transaction=>payments.resume(transaction,{...user,id:'00000000-0000-4000-8000-000000000001'},order.id,now)));
 await db.product.update({where:{id:order.productId},data:{active:false}});
 await assert.rejects(db.$transaction(transaction=>payments.resume(transaction,user,order.id,now)),/下架/);
 await db.product.update({where:{id:order.productId},data:{active:true}});
 await db.product.update({where:{id:order.productId},data:{priceFen:order.amountFen+100}});
 await assert.rejects(db.$transaction(transaction=>payments.resume(transaction,user,order.id,now)),/价格已变化/);
 await db.product.update({where:{id:order.productId},data:{priceFen:order.amountFen}});
 assert.equal((await db.$transaction(transaction=>payments.create(transaction,user,{productId:order.productId},now,1))).id,order.id);
 const receipt:PaymentReceipt={outTradeNo:order.outTradeNo,platformId:'dup-paid:'+run,amountFen:order.amountFen,environment:1,status:'paid',paidAt:now,eventKey:'dup-paid:'+run,source:'query'};
 await db.$transaction(transaction=>payments.receipt(transaction,receipt,now));
 await assert.rejects(db.$transaction(transaction=>payments.resume(transaction,user,order.id,now)),/不能继续支付/);
 const historical=await db.order.create({data:{userId:user.id,productId:order.productId,amountFen:order.amountFen,outTradeNo:'dup-old:'+run,environment:1,snapshot:order.snapshot as Prisma.InputJsonValue}});
 const duplicateReceipt={...receipt,outTradeNo:historical.outTradeNo,platformId:'dup-old-paid:'+run,eventKey:'dup-old-paid:'+run};
 const review=await db.$transaction(transaction=>payments.receipt(transaction,duplicateReceipt,now));
 assert.equal(review.status,'paid_review');assert.equal(review.deliveryError,'DUPLICATE_OWNERSHIP');
 assert.equal(await db.rewardGrant.count({where:{userId:user.id,itemId:'skin-pink'}}),1);
 await db.$transaction(transaction=>payments.receipt(transaction,{...duplicateReceipt,status:'refunded',refundId:'dup-refund:'+run,eventKey:'dup-refund:'+run},now));
 assert.equal(await db.rewardGrant.count({where:{userId:user.id,itemId:'skin-pink',remaining:1}}),1);
 assert.equal((await db.order.findUniqueOrThrow({where:{id:historical.id}})).status,'refunded');
 const memberOrder=await db.$transaction(transaction=>payments.create(transaction,user,{productId:'skin_char_02_vip'},now,1));
 await db.entitlement.updateMany({where:{userId:user.id},data:{expireAt:now}});
 await assert.rejects(db.$transaction(transaction=>payments.resume(transaction,user,memberOrder.id,now)),/会员已到期/);
 return 14;
}
