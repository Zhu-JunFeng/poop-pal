import {Prisma,User} from '@prisma/client';import {randomBytes} from 'node:crypto';import {z} from 'zod';import {ensure,notFound} from './errors';import {membership} from './membership';
type Tx=Prisma.TransactionClient;
export const products=require('@tongtong/shared/src/products-v1.json') as {version:string;items:Array<{id:string;name:string;type:string;priceFen:number;durationDays?:number;itemId?:string;once?:boolean;memberOnly?:boolean;baseProductId?:string;scope?:string}>};
const snapshotSchema=z.object({version:z.literal('products-v1'),id:z.string(),name:z.string(),type:z.enum(['membership','cosmetic','report']),priceFen:z.number().int().positive(),durationDays:z.number().int().positive().optional(),itemId:z.string().optional(),once:z.boolean().optional(),memberOnly:z.boolean().optional(),baseProductId:z.string().optional(),scope:z.enum(['team','user']).optional(),teamId:z.string().uuid().optional()});
// Only a verified server adapter may produce receipts. No client receipt endpoint exists.
export type PaymentReceipt={outTradeNo:string;platformId:string;amountFen:number;environment:number;status:'paid'|'refunded';paidAt:Date;eventKey:string;source:'query'|'notification';refundId?:string};
export class Payments {
 async pendingCosmetic(tx:Tx,userId:string,productId:string,itemId:string,amountFen:number,environment:number,teamId?:string){
  const pending=await tx.order.findFirst({where:{environment,status:{in:['created','paid_review']},...(teamId?{}:{userId}),AND:[{snapshot:{path:['itemId'],equals:itemId}},...(teamId?[{snapshot:{path:['teamId'],equals:teamId}}]:[])]},orderBy:{createdAt:'asc'}});
  if(!pending)return null;
  ensure(pending.status==='created'&&pending.userId===userId&&pending.productId===productId&&pending.amountFen===amountFen,'此外观已有待处理订单，请先查询订单或联系客服');
  return pending;
 }
 async catalog(tx:Tx,userId:string,now:Date){const live=await tx.product.findMany({where:{active:true}}),vip=(await membership(tx,userId,now)).active;const eligible=live.filter(p=>{const d=products.items.find(x=>x.id===p.id);return d&&(!d.memberOnly||vip);});return {version:products.version,items:eligible.filter(p=>!eligible.some(other=>products.items.find(x=>x.id===other.id)?.baseProductId===p.id)).map(p=>({id:p.id,name:p.name,priceFen:p.priceFen,type:p.type,scope:products.items.find(x=>x.id===p.id)?.scope||'user',memberOnly:!!products.items.find(x=>x.id===p.id)?.memberOnly}))};}
 async create(tx:Tx,u:User,body:unknown,now:Date,environment:number){await tx.$queryRaw`SELECT id FROM "user" WHERE id=${u.id}::uuid FOR UPDATE`;const {productId,teamId}=z.object({productId:z.string(),teamId:z.string().uuid().optional()}).strict().parse(body);const p=await tx.product.findUnique({where:{id:productId}}),definition=products.items.find(x=>x.id===productId);ensure(p?.active&&definition,'商品暂未上架');if(definition.memberOnly)ensure((await membership(tx,u.id,now)).active,'此商品需要有效会员');if(definition.once)ensure(!await tx.order.findFirst({where:{userId:u.id,productId,paidAt:{not:null}}}),'该首单卡面已购买过');if(definition.scope==='team'){ensure(teamId,'请选择队伍');await tx.$queryRaw`SELECT id FROM team WHERE id=${teamId}::uuid FOR UPDATE`;const team=await tx.team.findUnique({where:{id:teamId}});ensure(team&&!team.disbandedAt&&team.ownerId===u.id,'仅队长可以购买本队外观');ensure(!await tx.teamEntitlement.findFirst({where:{teamId,itemId:definition.itemId,OR:[{expireAt:null},{expireAt:{gt:now}}]}}),'队伍已经拥有此外观');}else ensure(!teamId,'此商品不绑定队伍');if(definition.type==='cosmetic'&&definition.scope!=='team')ensure(!await tx.rewardGrant.findFirst({where:{userId:u.id,itemId:definition.itemId,remaining:{gt:0},OR:[{expireAt:null},{expireAt:{gt:now}}]}}),'已经拥有这个外观');if(definition.type==='cosmetic'){ensure(definition.itemId,'商品外观未配置');const pending=await this.pendingCosmetic(tx,u.id,productId,definition.itemId,p.priceFen,environment,teamId);if(pending)return pending;}const snapshot=snapshotSchema.parse({...definition,name:p.name,priceFen:p.priceFen,version:products.version,...(teamId?{teamId}:{})});return tx.order.create({data:{userId:u.id,productId:p.id,amountFen:p.priceFen,outTradeNo:'tt'+randomBytes(15).toString('hex'),snapshot,environment,createdAt:now}});}
 async owned(tx:Tx,userId:string,id:string){const order=await tx.order.findFirst({where:{id,userId}});if(!order)throw notFound();return order;}
 async resume(tx:Tx,user:User,id:string,now:Date){
  await tx.$queryRaw`SELECT id FROM "user" WHERE id=${user.id}::uuid FOR UPDATE`;
  const order=await this.owned(tx,user.id,id);await tx.$queryRaw`SELECT id FROM "order" WHERE id=${id}::uuid FOR UPDATE`;
  const current=await tx.order.findUniqueOrThrow({where:{id}});ensure(current.status==='created','此订单不能继续支付');
  const snapshot=snapshotSchema.parse(current.snapshot),product=await tx.product.findUnique({where:{id:current.productId}});
  ensure(product?.active&&product.priceFen===current.amountFen&&snapshot.priceFen===current.amountFen,'商品已下架或价格已变化，请联系客服处理原订单');
  if(snapshot.memberOnly)ensure((await membership(tx,user.id,now)).active,'会员已到期，此会员价订单不能继续支付');
  if(snapshot.once)ensure(!await tx.order.findFirst({where:{userId:user.id,productId:current.productId,paidAt:{not:null}}}),'首单权益已购买');
  if(snapshot.scope==='team'){
   ensure(snapshot.teamId,'队伍订单缺少归属，请人工核查');await tx.$queryRaw`SELECT id FROM team WHERE id=${snapshot.teamId}::uuid FOR UPDATE`;
   const team=await tx.team.findUnique({where:{id:snapshot.teamId}});ensure(team&&!team.disbandedAt&&team.ownerId===user.id,'队伍归属已变化，请联系客服处理原订单');
   ensure(!await tx.teamEntitlement.findFirst({where:{teamId:team.id,itemId:snapshot.itemId,OR:[{expireAt:null},{expireAt:{gt:now}}]}}),'队伍已拥有此外观');
  }else if(snapshot.type==='cosmetic')ensure(!await tx.rewardGrant.findFirst({where:{userId:user.id,itemId:snapshot.itemId,remaining:{gt:0},OR:[{expireAt:null},{expireAt:{gt:now}}]}}),'已经拥有此外观');
  return current;
 }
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
  if(p.scope==='team'&&p.teamId)await tx.$queryRaw`SELECT id FROM team WHERE id=${p.teamId}::uuid FOR UPDATE`;
  const target=p.scope==='team'&&p.teamId?await tx.team.findUnique({where:{id:p.teamId}}):null;
  if(receipt.status==='paid'&&current.status!=='delivered'&&(user.deletedAt||(p.scope==='team'&&(!target||target.disbandedAt)))){await tx.order.update({where:{id:order.id},data:{status:'paid_review',wxOrderId:receipt.platformId,paidAt:receipt.paidAt,deliveryError:user.deletedAt?'ACCOUNT_DELETED':'TARGET_TEAM_UNAVAILABLE'}});await tx.paymentEvent.create({data:{key:receipt.eventKey,orderId:order.id,kind:'paid_review',evidence:{source:receipt.source,amountFen:receipt.amountFen,reason:user.deletedAt?'ACCOUNT_DELETED':'TARGET_TEAM_UNAVAILABLE'},createdAt:now}});return tx.order.findUniqueOrThrow({where:{id:order.id}});}
  if(receipt.status==='paid'){
   ensure(current.status!=='refunded','订单已退款，不可重新发货');
   if(current.status!=='delivered'){
    if(p.type==='cosmetic'){
     ensure(p.itemId,'外观快照缺失');
     const owned=p.scope==='team'?await tx.teamEntitlement.findFirst({where:{teamId:p.teamId,itemId:p.itemId,sourceKey:{not:'order:'+order.id},OR:[{expireAt:null},{expireAt:{gt:now}}]}}):await tx.rewardGrant.findFirst({where:{userId:order.userId,itemId:p.itemId,remaining:{gt:0},sourceKey:{not:'order:'+order.id+':'+p.itemId},OR:[{expireAt:null},{expireAt:{gt:now}}]}});
     if(owned||current.deliveryError==='DUPLICATE_OWNERSHIP'){
      await tx.order.update({where:{id:order.id},data:{status:'paid_review',wxOrderId:receipt.platformId,paidAt:current.paidAt||receipt.paidAt,deliveryError:'DUPLICATE_OWNERSHIP'}});
      await tx.paymentEvent.create({data:{key:receipt.eventKey,orderId:order.id,kind:'paid_review',evidence:{source:receipt.source,amountFen:receipt.amountFen,reason:'DUPLICATE_OWNERSHIP'},createdAt:now}});
      return tx.order.findUniqueOrThrow({where:{id:order.id}});
     }
    }
    await tx.order.update({where:{id:order.id},data:{status:'delivered',wxOrderId:receipt.platformId,paidAt:receipt.paidAt,deliveredAt:now,deliveryError:null}});
    if(p.type==='membership')await this.renew(tx,order.userId,now);
    else if(p.type==='cosmetic'&&p.scope==='team'){ensure(p.teamId&&p.itemId,'队伍外观快照缺失');await tx.teamEntitlement.upsert({where:{sourceKey:'order:'+order.id},update:{},create:{teamId:p.teamId,itemId:p.itemId,sourceKey:'order:'+order.id}});}
    else if(p.type==='cosmetic'){ensure(p.itemId,'外观快照缺失');await tx.rewardGrant.upsert({where:{sourceKey:'order:'+order.id+':'+p.itemId},update:{},create:{userId:order.userId,itemId:p.itemId,sourceKey:'order:'+order.id+':'+p.itemId,quantity:1,remaining:1,createdAt:now}});}
    else await tx.entitlement.upsert({where:{sourceKey:'order:'+order.id},update:{},create:{userId:order.userId,productId:order.productId,sourceKey:'order:'+order.id}});
   }
  }else{
   ensure(!!receipt.refundId,'退款凭据不完整');await tx.order.update({where:{id:order.id},data:{status:'refunded',wxOrderId:receipt.platformId,paidAt:current.paidAt||receipt.paidAt,refundedAt:current.refundedAt||now,deliveryError:null}});await tx.entitlement.updateMany({where:{sourceKey:'order:'+order.id},data:{expireAt:now}});await tx.rewardGrant.updateMany({where:{sourceKey:{startsWith:'order:'+order.id+':'}},data:{remaining:0,expireAt:now}});await tx.teamEntitlement.updateMany({where:{sourceKey:'order:'+order.id},data:{expireAt:now}});await this.renew(tx,order.userId,now);
  }
  await tx.paymentEvent.create({data:{key:receipt.eventKey,orderId:order.id,kind:receipt.status,evidence:{source:receipt.source,amountFen:receipt.amountFen,environment:receipt.environment,platformId:receipt.platformId,...(receipt.refundId?{refundId:receipt.refundId}:{})},createdAt:now}});return tx.order.findUniqueOrThrow({where:{id:order.id}});
 }
}
