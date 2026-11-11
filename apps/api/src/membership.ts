import {Prisma} from '@prisma/client';
export async function membership(tx:Prisma.TransactionClient,userId:string,now:Date){const grants=await tx.entitlement.findMany({where:{userId,productId:{in:['vip_month','vip_quarter','vip_year']},expireAt:{gt:now}},orderBy:{expireAt:'desc'}});return {active:grants.length>0,expireAt:grants[0]?.expireAt||null,palCapacity:grants.length?3:1};}
