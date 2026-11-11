import {Prisma} from '@prisma/client';import {createHash} from 'node:crypto';import {ensure,notFound} from './errors';
type Tx=Prisma.TransactionClient;
export async function track(tx:Tx,scene:string,action:string,key:string){if(!await tx.share.findUnique({where:{scene}}))throw notFound();const eventKey=createHash('sha256').update(scene+':'+action+':'+key).digest('hex');await tx.shareEvent.upsert({where:{eventKey},create:{scene,action,eventKey},update:{}});return {ok:true};}
export async function joinScene(tx:Tx,scene:string|undefined,code:string){if(!scene)return null;const s=await tx.share.findUnique({where:{scene}});ensure(s?.kind==='team'&&(s.payload as {code?:string}).code===code,'邀请卡已失效，请重新打开');return scene;}
