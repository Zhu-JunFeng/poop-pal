import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {spawn} from 'node:child_process';import jwt from 'jsonwebtoken';import {Db} from '../src/db';import {config} from '../src/config';
const db=new Db();let server:ReturnType<typeof spawn>|undefined;const base='http://127.0.0.1:3101/api/v1';
async function main(){assert(process.env.DATABASE_URL?.includes('schema=sharing_'));await db.onModuleInit();const run=randomUUID().slice(0,8);const users=await Promise.all([0,1].map(i=>db.user.create({data:{openid:'share:'+run+i,inviteCode:'sh'+run+i}}))),tokens=users.map(u=>jwt.sign({sub:u.id,v:u.tokenVersion,kind:'access'},config.JWT_SECRET,{expiresIn:'1h'}));server=spawn(process.execPath,['dist/src/main.js'],{env:{...process.env,PORT:'3101'},stdio:'ignore'});for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:3101/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 async function call(path:string,body:unknown,token?:string,key=randomUUID()){const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});return {status:r.status,...await r.json()};}
 const team=await call('/teams',{name:'传播验证',type:'couple'},tokens[0]);assert.equal(team.status,200);const card=await call('/cards',{kind:'team',id:team.data.team.id},tokens[0]);assert.equal(card.status,200);const scene=card.data.scene,key=randomUUID();
 for(let i=0;i<3;i++)assert.equal((await call('/scene/'+scene+'/events',{action:'open'},undefined,key)).status,200);
 assert.equal(await db.shareEvent.count({where:{scene,action:'open'}}),1);assert.equal((await call('/scene/'+scene+'/events',{action:'test_done'})).status,200);assert.equal((await call('/scene/'+scene+'/events',{action:'join'})).status,400);
 assert.equal((await call('/scene/missing/events',{action:'open'})).status,404);
 const join=await call('/teams/join',{code:team.data.team.code,scene},tokens[1]);assert.equal(join.status,200);assert.equal(join.data.needApproval,true);assert.equal(await db.shareEvent.count({where:{scene,action:'join'}}),0);
 assert.equal((await call('/teams/'+team.data.team.id+'/approve',{userId:users[1].id,accept:true},tokens[0])).status,200);assert.equal(await db.shareEvent.count({where:{scene,action:'join'}}),1);
 assert.equal(await db.shareEvent.count({where:{scene}}),3);
 const cardKey=randomUUID(),firstCard=await call('/cards',{kind:'fortune'},tokens[0],cardKey);
 assert.equal(firstCard.status,200);assert.equal(firstCard.data.code.mock,true);
 const cached=await db.idempotency.findUniqueOrThrow({where:{key:users[0].id+':'+cardKey}});
 assert.equal((cached.response as {code?:unknown}).code,undefined);
 const repeatedCard=await call('/cards',{kind:'fortune'},tokens[0],cardKey);
 assert.equal(repeatedCard.data.scene,firstCard.data.scene);assert.equal(repeatedCard.data.code.mock,true);
 assert.equal(await db.share.count({where:{scene:firstCard.data.scene}}),1);
 console.log({run,passed:18,scope:'guest events; approved joins; card metadata committed independently of code generation; retry reuses scene'});
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{server?.kill('SIGTERM');await db.onModuleDestroy();});
