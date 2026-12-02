import 'reflect-metadata';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {NestFactory} from '@nestjs/core';
import {INestApplication} from '@nestjs/common';
import {Db} from '../src/db';
const {AppModule}=require('../dist/src/main');
const {Wechat}=require('../dist/src/wechat');
const {BizError}=require('../dist/src/errors');
const db=new Db();let app:INestApplication|undefined;
async function main(){
 assert(process.env.DATABASE_URL?.includes('schema=cards_'));await db.onModuleInit();
 app=await NestFactory.create(AppModule,{logger:false});await app.listen(3101,'127.0.0.1');
 const run=randomUUID().slice(0,8),wechat=app.get(Wechat);
 async function call(path:string,body:unknown,token?:string,key=randomUUID(),method='POST'){
  const response=await fetch('http://127.0.0.1:3101/api/v1'+path,{method,headers:{'Content-Type':'application/json','Idempotency-Key':key,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  return {status:response.status,...await response.json()};
 }
 const login=await call('/auth/login',{code:'local:cards_'+run});assert.equal(login.status,200);
 const originalCode=wechat.acode.bind(wechat);let failedScene='';
 async function unlocked(){await db.$transaction(async transaction=>{const rows=await transaction.$queryRaw<Array<{available:boolean}>>`SELECT pg_try_advisory_xact_lock(734822) AS available`;assert.equal(rows[0].available,true);});}
 wechat.acode=async(scene:string)=>{failedScene=scene;assert(await db.share.findUnique({where:{scene}}));await unlocked();throw new BizError(503,5000,'图片暂时未生成');};
 const key=randomUUID(),failed=await call('/cards',{kind:'fortune'},login.data.token,key);assert.equal(failed.status,503);
 const count=await db.share.count({where:{userId:login.data.user.id}});assert.equal(count,1);
 wechat.acode=originalCode;
 const retried=await call('/cards',{kind:'fortune'},login.data.token,key);assert.equal(retried.status,200);assert.equal(retried.data.scene,failedScene);assert.equal(retried.data.code.mock,true);assert.equal(await db.share.count({where:{userId:login.data.user.id}}),count);
 const originalCheck=wechat.check.bind(wechat);
 wechat.check=async()=>{await unlocked();throw new BizError(422,3004,'换个说法');};
 const rejected=await call('/me/profile',{nickname:'拒绝的昵称'},login.data.token,randomUUID(),'PATCH');assert.equal(rejected.status,422);assert.notEqual((await db.user.findUniqueOrThrow({where:{id:login.data.user.id}})).nickname,'拒绝的昵称');
 wechat.check=async(text:string,openid:string)=>{await unlocked();return originalCheck(text,openid);};
 const accepted=await call('/me/profile',{nickname:'审核通过'},login.data.token,randomUUID(),'PATCH');assert.equal(accepted.status,200);assert.equal(accepted.data.nickname,'审核通过');
 console.log({run,passed:13,scope:'Real database/HTTP; injected code failure and moderation; no transaction held during provider calls; same scene retry'});
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await app?.close();await db.onModuleDestroy();});
