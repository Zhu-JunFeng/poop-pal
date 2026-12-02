import fs from 'node:fs';
import {TeamReads} from '../src/team-reads';
import {growthReads} from '../src/growth-reads';
import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {spawn} from 'node:child_process';import jwt from 'jsonwebtoken';import {Db} from '../src/db';import {config} from '../src/config';
const db=new Db();let server:ReturnType<typeof spawn>|undefined;const base='http://127.0.0.1:3101/api/v1';
async function main(){assert(process.env.DATABASE_URL?.includes('schema=reactions_'));await db.onModuleInit();const run=randomUUID().slice(0,8);const users=await Promise.all([0,1].map(i=>db.user.create({data:{openid:'reaction:'+run+i,inviteCode:'sh'+run+i}}))),tokens=users.map(u=>jwt.sign({sub:u.id,v:u.tokenVersion,kind:'access'},config.JWT_SECRET,{expiresIn:'1h'}));server=spawn(process.execPath,['dist/src/main.js'],{env:{...process.env,PORT:'3101'},stdio:'ignore'});for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:3101/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 async function call(path:string,body:unknown,token?:string,key=randomUUID()){const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});return {status:r.status,...await r.json()};}

 await db.buddy.create({data:{aUser:users[0].id,bUser:users[1].id,status:'active'}});
 const record=await db.record.create({data:{userId:users[1].id,ts:new Date(),dayKey:'2026-11-14',shape:1,review:'test',reviewId:1}});
 const historical=await db.reaction.create({data:{recordId:record.id,fromUser:users[1].id,toUser:users[0].id,sticker:1,createdAt:new Date('2020-01-01')}});
 await db.$executeRawUnsafe('DROP INDEX reaction_record_id_from_user_idx');
 await db.$executeRawUnsafe('CREATE UNIQUE INDEX reaction_record_id_from_user_key ON reaction(record_id,from_user)');
 for(const sql of fs.readFileSync('prisma/migrations/202611140027_repeat_reactions/migration.sql','utf8').replace(/--[^\n]*/g,'').split(';').filter(x=>x.trim()))await db.$executeRawUnsafe(sql);
 assert.deepEqual(await db.reaction.findUnique({where:{id:historical.id}}),historical);
 const path='/records/'+record.id+'/reactions', key=randomUUID();
 const first=await call(path,{sticker:1},tokens[0],key);assert.equal(first.status,200,JSON.stringify(first));
 const retry=await call(path,{sticker:1},tokens[0],key);assert.equal(retry.status,200);
 assert.equal(await db.reaction.count({where:{recordId:record.id,fromUser:users[0].id}}),1);
 const concurrent=await Promise.all([call(path,{sticker:1},tokens[0]),call(path,{text:'今天不错'},tokens[0])]);
 assert.deepEqual(concurrent.map(x=>x.status).sort(),[200,429]);
 assert.equal(await db.reaction.count({where:{recordId:record.id,fromUser:users[0].id}}),2);
 const counts=await growthReads(db,users[0].id,'2026-11-14');assert.equal(counts.reactionCounts.sent,1);
 assert.equal((await growthReads(db,users[1].id,'2026-11-14')).reactionCounts.received,1);
 await new Promise(r=>setTimeout(r,1100));
 assert.equal((await call(path,{text:'今天不错'},tokens[0])).status,200);
 assert.equal((await call(path,{text:'今天不错'},tokens[0])).status,200);
 assert.equal(await db.reaction.count({where:{recordId:record.id,fromUser:users[0].id}}),4);
 assert.equal((await call(path,{text:'[risk]'},tokens[0])).status,422);
 assert.equal(await db.reaction.count({where:{recordId:record.id,fromUser:users[0].id}}),4);
 await db.reaction.createMany({data:Array.from({length:16},()=>({recordId:record.id,fromUser:users[0].id,toUser:users[1].id,sticker:1,createdAt:new Date(Date.now()-3000)}))});
 await new Promise(r=>setTimeout(r,1100));assert.equal((await call(path,{sticker:1},tokens[0])).status,429);
 await db.user.update({where:{id:users[1].id},data:{settings:{visibility:'self'}}});
 assert.equal((await call(path,{sticker:1},tokens[0])).status,404);
 assert.equal(await db.reaction.count({where:{recordId:record.id,fromUser:users[0].id}}),20);
 const team=await db.team.create({data:{name:'回应测试',type:'pal',ownerId:users[0].id,code:run,codeExpireAt:new Date(Date.now()+86400000),crestSeed:1}});
 await db.teamMember.createMany({data:users.map(u=>({teamId:team.id,userId:u.id,type:'pal',joinedAt:new Date('2020-01-01')}))});
 const scored=await new TeamReads().scoreInputs(db,team.id,'2026-11-14');
 assert.equal(scored.reactions.length,1,'Only first sender-record reaction affects competitive factors');
 console.log('PASS real PostgreSQL/Redis: repeated sticker/text, retry, concurrency, throttle, distinct achievement counts, privacy');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{server?.kill('SIGTERM');await db.onModuleDestroy();});
