import {Prisma,User} from '@prisma/client';import {randomBytes} from 'node:crypto';import {z} from 'zod';import {ensure,notFound} from './errors';import {membership} from './membership';
type Tx=Prisma.TransactionClient;
export const products=require('@tongtong/shared/src/products-v1.json') as {version:string;items:Array<{id:string;name:string;type:string;priceFen:number;durationDays?:number;itemId?:string}>};
const snapshotSchema=z.object({version:z.literal('products-v1'),id:z.string(),name:z.string(),type:z.enum(['membership','cosmetic','report']),priceFen:z.number().int().positive(),durationDays:z.number().int().positive().optional(),itemId:z.string().optional()});
// Only a verified server adapter may produce receipts. No client receipt endpoint exists.
export type PaymentReceipt={outTradeNo:string;platformId:string;amountFen:number;environment:number;status:'paid'|'refunded';paidAt:Date;eventKey:string;source:'query'|'notification';refundId?:string};
export class Payments {
 async catalog(tx:Tx){const live=await tx.product.findMany({where:{active:true}});return {version:products.version,items:live.filter(p=>products.items.some(x=>x.id===p.id)).map(p=>({id:p.id,name:p.name,priceFen:p.priceFen,type:p.type}))};}
 async create(tx:Tx,u:User,body:unknown,now:Date,environment:number){await tx.$queryRaw`SELECT id FROM "user" WHERE id=${u.id}::uuid FOR UPDATE`;const {productId}=z.object({productId:z.string()}).strict().parse(body);const p=await tx.product.findUnique({where:{id:productId}}),definition=products.items.find(x=>x.id===productId);ensure(p?.active&&definition,'商品暂未上架');if(definition.type==='cosmetic')ensure(!await tx.rewardGrant.findFirst({where:{userId:u.id,itemId:definition.itemId,remaining:{gt:0},OR:[{expireAt:null},{expireAt:{gt:now}}]}}),'已经拥有这个外观');if(definition.type==='cosmetic'){const pending=await tx.order.findFirst({where:{userId:u.id,productId,status:'created',environment,amountFen:p.priceFen},orderBy:{createdAt:'desc'}});if(pending)return pending;}const snapshot=snapshotSchema.parse({...definition,name:p.name,priceFen:p.priceFen,version:products.version});return tx.order.create({data:{userId:u.id,productId:p.id,amountFen:p.priceFen,outTradeNo:'tt'+randomBytes(15).toString('hex'),snapshot,environment,createdAt:now}});}
 async owned(tx:Tx,userId:string,id:string){const order=await tx.order.findFirst({where:{id,userId}});if(!order)throw notFound();return order;}
 async list(tx:Tx,userId:string){return {items:await tx.order.findMany({where:{userId},orderBy:{createdAt:'desc'},take:50,select:{id:true,outTradeNo:true,productId:true,amountFen:true,status:true,createdAt:true,paidAt:true,deliveredAt:true,refundedAt:true}})};}
 async renew(tx:Tx,userId:string,now:Date){
  const legacy=await tx.entitlement.findMany({where:{userId,productId:{in:['vip_month','vip_quarter','vip_year']},NOT:{sourceKey:{startsWith:'order:'}},expireAt:{not:null}}});let end=Math.max(0,...legacy.map(x=>+x.expireAt!));
  const orders=await tx.order.findMany({where:{userId,status:'delivered',productId:{in:['vip_month','vip_quarter','vip_year']},paidAt:{not:null}},orderBy:[{paidAt:'asc'},{id:'asc'}]});for(const order of orders){const p=snapshotSchema.parse(order.snapshot);ensure(p.durationDays,'订单期限未知，需人工核查');end=Math.max(end,+order.paidAt!)+p.durationDays*86400000;await tx.entitlement.upsert({where:{sourceKey:'order:'+order.id},create:{sourceKey:'order:'+order.id,userId,productId:order.productId,expireAt:new Date(end)},update:{expireAt:new Date(end)}});}return membership(tx,userId,now);
 }
 async receipt(tx:Tx,receipt:PaymentReceipt,now:Date){
  const order=await tx.order.findUnique({where:{outTradeNo:receipt.outTradeNo}});if(!order)throw notFound();await tx.$queryRaw`SELECT id FROM "user" WHERE id=${order.userId}::uuid FOR UPDATE`;await tx.$queryRaw`SELECT id FROM "order" WHERE id=${order.id}::uuid FOR UPDATE`;const current=await tx.order.findUniqueOrThrow({where:{id:order.id}});const p=snapshotSchema.parse(current.snapshot);
  ensure(receipt.amountFen===current.amountFen&&p.priceFen===current.amountFen&&receipt.environment===current.environment,'支付金额或环境不匹配');ensure(!current.wxOrderId||current.wxOrderId===receipt.platformId,'平台订单号不匹配');ensure(Number.isFinite(+receipt.paidAt)&&receipt.paidAt<=now,'支付时间不合法');ensure(receipt.platformId.length>0&&receipt.eventKey.length>0,'支付凭据不完整');
  const event=await tx.paymentEvent.findUnique({where:{key:receipt.eventKey}});if(event){ensure(event.orderId===order.id,'支付事件所属订单不匹配');return current;}
  const user=await tx.user.findUniqueOrThrow({where:{id:order.userId}});
  if(receipt.status==='paid')ensure(current.status!=='refunded','订单已退款，不可重新发货');
  if(receipt.status==='paid'&&user.deletedAt){await tx.order.update({where:{id:order.id},data:{status:'paid_review',wxOrderId:receipt.platformId,paidAt:receipt.paidAt,deliveryError:'ACCOUNT_DELETED'}});await tx.paymentEvent.create({data:{key:receipt.eventKey,orderId:order.id,kind:'paid_review',evidence:{source:receipt.source,amountFen:receipt.amountFen,reason:'ACCOUNT_DELETED'},createdAt:now}});return tx.order.findUniqueOrThrow({where:{id:order.id}});}
  if(receipt.status==='paid'){
   ensure(current.status!=='refunded','订单已退款，不可重新发货');
   if(current.status!=='delivered'){
    await tx.order.update({where:{id:order.id},data:{status:'delivered',wxOrderId:receipt.platformId,paidAt:receipt.paidAt,deliveredAt:now,deliveryError:null}});
    if(p.type==='membership')await this.renew(tx,order.userId,now);
    else if(p.type==='cosmetic'){ensure(p.itemId,'外观快照缺失');await tx.rewardGrant.upsert({where:{sourceKey:'order:'+order.id+':'+p.itemId},update:{},create:{userId:order.userId,itemId:p.itemId,sourceKey:'order:'+order.id+':'+p.itemId,quantity:1,remaining:1,createdAt:now}});}
    else await tx.entitlement.upsert({where:{sourceKey:'order:'+order.id},update:{},create:{userId:order.userId,productId:order.productId,sourceKey:'order:'+order.id}});
   }
  }else{
   ensure(!!receipt.refundId,'退款凭据不完整');await tx.order.update({where:{id:order.id},data:{status:'refunded',wxOrderId:receipt.platformId,paidAt:current.paidAt||receipt.paidAt,refundedAt:current.refundedAt||now,deliveryError:null}});await tx.entitlement.updateMany({where:{sourceKey:'order:'+order.id},data:{expireAt:now}});await tx.rewardGrant.updateMany({where:{sourceKey:{startsWith:'order:'+order.id+':'}},data:{remaining:0,expireAt:now}});await this.renew(tx,order.userId,now);
  }
  await tx.paymentEvent.create({data:{key:receipt.eventKey,orderId:order.id,kind:receipt.status,evidence:{source:receipt.source,amountFen:receipt.amountFen,environment:receipt.environment,platformId:receipt.platformId,...(receipt.refundId?{refundId:receipt.refundId}:{})},createdAt:now}});return tx.order.findUniqueOrThrow({where:{id:order.id}});
 }
}
