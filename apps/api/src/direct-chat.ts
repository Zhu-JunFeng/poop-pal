import {Prisma,User} from '@prisma/client';
import {z} from 'zod';
import {BizError,ensure} from './errors';
import {profileAvatar} from './profile';
import {chatDto,TeamChat} from './team-chat';
import {Notify} from './notify';
type Tx=Prisma.TransactionClient;
const cutoff=(now:Date)=>new Date(+now-30*86400000);
const denied=()=>new BizError(403,3002,'私聊已不可用，双方需要在同一队伍中');
export class DirectChat {
 // Recheck both membership IDs, not just user IDs: rejoining never restores access.
 async access(tx:Tx,userId:string,id:string){
  const chat=await tx.directChat.findUnique({where:{id}});if(!chat)throw denied();
  const members=await tx.teamMember.findMany({where:{id:{in:[chat.memberA,chat.memberB]},teamId:chat.teamId,leftAt:null,team:{disbandedAt:null},user:{deletedAt:null}}});
  if(members.length!==2||!members.some(m=>m.userId===userId))throw denied();
  return {chat,peer:members.find(m=>m.userId!==userId)!};
 }
 async open(tx:Tx,u:User,teamId:string,body:unknown,now:Date){
  const {userId}=z.object({userId:z.string().uuid()}).strict().parse(body);ensure(userId!==u.id,'不能与自己私聊');
  const a=await new TeamChat().member(tx,u.id,teamId),b=await new TeamChat().member(tx,userId,teamId);
  const [memberA,memberB]=[a.id,b.id].sort();
  const chat=await tx.directChat.upsert({where:{memberA_memberB:{memberA,memberB}},create:{teamId,memberA,memberB,createdAt:now},update:{}});
  await this.access(tx,u.id,chat.id);return {id:chat.id};
 }
 async list(tx:Tx,userId:string,id:string,q:unknown,now:Date){
  const {peer}=await this.access(tx,userId,id);
  const input=z.object({before:z.coerce.number().int().positive().optional(),after:z.coerce.number().int().min(0).optional(),changedSince:z.string().datetime().optional()}).strict().parse(q);
  ensure(!(input.before&&input.after!==undefined),'分页参数冲突');
  const where={chatId:id,hiddenAt:null,createdAt:{gte:cutoff(now)}};
  const rows=await tx.directMessage.findMany({where:{...where,seq:{...(input.before?{lt:input.before}:{}),...(input.after!==undefined?{gt:input.after}:{})}},orderBy:{seq:input.after!==undefined?'asc':'desc'},take:51});
  const more=rows.length>50;rows.splice(50);if(input.after===undefined)rows.reverse();
  const users=await tx.user.findMany({where:{id:{in:[userId,peer.userId]}},select:{id:true,nickname:true,settings:true}});
  const removed=input.changedSince?await tx.directMessage.findMany({where:{chatId:id,hiddenAt:{gte:new Date(input.changedSince)}},select:{seq:true}}):[];
  return {peer:{id:peer.userId,nickname:users.find(u=>u.id===peer.userId)?.nickname},syncAt:now.toISOString(),retainedSince:cutoff(now),removed:removed.map(m=>m.seq),more,items:rows.map(r=>{const u=users.find(u=>u.id===r.userId);return {...r,nickname:u?.nickname||'蹲友',avatar:profileAvatar(u?.settings||{}),mine:r.userId===userId};})};
 }
 async send(tx:Tx,u:User,id:string,body:unknown,now:Date){
  await this.access(tx,u.id,id);const input=chatDto.parse(body);
  const old=await tx.directMessage.findUnique({where:{userId_clientId:{userId:u.id,clientId:input.clientId}}});
  if(old){ensure(old.chatId===id&&!old.hiddenAt&&old.createdAt>=cutoff(now)&&old.text===(input.text||null)&&old.sticker===(input.sticker||null),'请求标识已使用或消息已不可见');return old;}
  // All writes share the existing transaction barrier, including membership changes.
  const count=(since:Date)=>tx.directMessage.count({where:{userId:u.id,createdAt:{gt:since}}});
  if(await count(new Date(+now-60000))>=20||await count(new Date(+now-1000))>=2)throw new BizError(429,3003,'慢一点，让队友接上话');
  const c=await tx.directChat.update({where:{id},data:{seq:{increment:1}}});
  return tx.directMessage.create({data:{...input,chatId:id,userId:u.id,seq:c.seq,createdAt:now}});
 }
 async read(tx:Tx,userId:string,id:string,body:unknown,now:Date){
  await this.access(tx,userId,id);const {seq}=z.object({seq:z.number().int().min(0)}).strict().parse(body);
  if(seq)ensure(await tx.directMessage.findFirst({where:{chatId:id,seq,hiddenAt:null,createdAt:{gte:cutoff(now)}}}),'消息不可见');
  const where={chatId_userId:{chatId:id,userId}};
  const prev=await tx.directChatState.findUnique({where});
  await tx.directChatState.upsert({where,create:{chatId:id,userId,readSeq:seq,activeAt:now},update:{activeAt:now}});
  await tx.directChatState.updateMany({where:{chatId:id,userId,readSeq:{lt:seq}},data:{readSeq:seq}});
  if(seq>(prev?.readSeq||0)&&!await this.count(tx,userId,id,seq,now))await tx.directChatState.update({where,data:{episode:{increment:1}}});return {ok:true};
 }
 count(tx:Tx,userId:string,id:string,seq:number,now:Date){return tx.directMessage.count({where:{chatId:id,userId:{not:userId},seq:{gt:seq},hiddenAt:null,createdAt:{gte:cutoff(now)}}});}
 async unread(tx:Tx,userId:string,now:Date){
  const members=await tx.teamMember.findMany({where:{userId,leftAt:null},select:{id:true}}),ids=members.map(m=>m.id);
  const chats=await tx.directChat.findMany({where:{OR:[{memberA:{in:ids}},{memberB:{in:ids}}]}});const items=[];
  for(const c of chats){let peer;try{peer=(await this.access(tx,userId,c.id)).peer;}catch(e){if(e instanceof BizError&&e.status===403)continue;throw e;}
   const state=await tx.directChatState.findUnique({where:{chatId_userId:{chatId:c.id,userId}}});const profile=await tx.user.findUnique({where:{id:peer.userId},select:{nickname:true}});items.push({chatId:c.id,teamId:c.teamId,userId:peer.userId,nickname:profile?.nickname||'队友',notify:state?.notify===true,count:await this.count(tx,userId,c.id,state?.readSeq||0,now)});
  }return {available:true,total:items.reduce((sum,i)=>sum+i.count,0),items};
 }
 async prefs(tx:Tx,userId:string,id:string,body:unknown){await this.access(tx,userId,id);const {enabled}=z.object({enabled:z.boolean()}).strict().parse(body);await tx.directChatState.upsert({where:{chatId_userId:{chatId:id,userId}},create:{chatId:id,userId,notify:enabled},update:{notify:enabled}});return {ok:true};}
 async report(tx:Tx,u:User,body:unknown,now:Date){
  const b=z.object({targetType:z.literal('direct_chat'),targetId:z.string().uuid(),reason:z.string().trim().min(1).max(200)}).strict().parse(body);
  const m=await tx.directMessage.findUnique({where:{id:b.targetId}});if(!m)throw denied();await this.access(tx,u.id,m.chatId);ensure(!m.hiddenAt&&m.createdAt>=cutoff(now),'消息不可见');
  const old=await tx.moderationCase.findFirst({where:{reporterId:u.id,targetType:b.targetType,targetId:b.targetId,status:'pending'}});if(old)return {id:old.id};
  const c=await tx.moderationCase.create({data:{...b,reporterId:u.id,subjectId:m.userId,evidence:m.text||`贴纸${m.sticker}`,createdAt:now,updatedAt:now}});
  await tx.auditLog.create({data:{actor:u.id,action:'moderation.report',targetId:c.id,detail:{targetType:b.targetType},createdAt:now}});return {id:c.id};
 }
 async eligible(tx:Tx,userId:string,id:string,episode:number,now:Date){
  try{await this.access(tx,userId,id);}catch(e){if(e instanceof BizError&&e.status===403)return false;throw e;}
  const s=await tx.directChatState.findUnique({where:{chatId_userId:{chatId:id,userId}}});if(!s?.notify||s.episode!==episode||(s.activeAt&&+now-+s.activeAt<15000))return false;
  return !!await tx.directMessage.findFirst({where:{chatId:id,userId:{not:userId},seq:{gt:s.readSeq},hiddenAt:null,createdAt:{gte:cutoff(now),lte:new Date(+now-60000)}}});
 }
 async maintenance(tx:Tx,notify:Notify,now:Date){
  const users=await tx.user.findMany({where:{deletedAt:{not:null}},select:{id:true}});
  await tx.directMessage.deleteMany({where:{OR:[{createdAt:{lt:cutoff(now)}},{userId:{in:users.map(u=>u.id)}}]}});
  await tx.directChatState.deleteMany({where:{userId:{in:users.map(u=>u.id)}}});
  for(const s of await tx.directChatState.findMany({where:{notify:true}})){
   const episodeKey=`direct:${s.id}:${s.episode}`;
   // Hidden/expired messages can empty an unread episode without a read request.
   if(!await this.count(tx,s.userId,s.chatId,s.readSeq,now)&&await tx.notification.findUnique({where:{key:episodeKey}})){
    await tx.directChatState.update({where:{id:s.id},data:{episode:{increment:1}}});
    await tx.notification.updateMany({where:{key:episodeKey,status:'queued'},data:{status:'cancelled'}});continue;
   }
   if(!await this.eligible(tx,s.userId,s.chatId,s.episode,now))continue;
   const u=await tx.user.findUniqueOrThrow({where:{id:s.userId}}),key=`direct:${s.id}:${s.episode}`;
   await notify.queue(tx,u,'direct_chat',key,now);
   await tx.notification.updateMany({where:{key,status:'queued'},data:{payload:{text:'队友给你发来新消息，来看看吧。',chatId:s.chatId,episode:s.episode}}});
  }
 }
}
