// Local-only HTTP + database acceptance. All mutations use fresh disposable accounts.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(new URL('../apps/api/package.json',import.meta.url));const {PrismaClient}=require('@prisma/client'),jwt=require('jsonwebtoken');
assert.equal(process.env.APP_ENV,'local');assert(['localhost','127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname));const db=new PrismaClient();const base='http://127.0.0.1:3100/api/v1',suffix=Date.now().toString(36);let userId;
async function call(path,method='GET',data,token){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),'Idempotency-Key':crypto.randomUUID()},body:data?JSON.stringify(data):undefined});return {status:r.status,...await r.json()};}
try{const login=await call('/auth/login','POST',{code:'local:session-'+suffix});assert.equal(login.code,0);const {token,user}=login.data;userId=user.id;assert.equal(user.profileComplete,false);assert.equal((await call('/me','GET',null,token)).data.user.profileComplete,false);
const avatar='data:image/jpeg;base64,'+Buffer.from([255,216,255,224,1,2,255,217]).toString('base64');
assert.notEqual((await call('/me/profile','PATCH',{nickname:'阿峰',avatar:'wxfile://bad'},token)).code,0);
assert.equal((await call('/me/profile','PATCH',{nickname:'阿峰'},token)).data.profileComplete,false);
const saved=await call('/me/profile','PATCH',{avatar},token);assert.equal(saved.data.profileComplete,true);const row=await db.user.findUniqueOrThrow({where:{id:userId}});assert.equal(row.settings.profileVersion,1);
const again=await call('/auth/login','POST',{code:'local:session-'+suffix});assert.equal(again.data.user.id,userId);assert.equal(again.data.user.profileComplete,true);
await db.user.update({where:{id:userId},data:{settings:{avatar}}});assert.equal((await call('/me','GET',null,token)).data.user.profileComplete,true);assert.equal((await db.user.findUniqueOrThrow({where:{id:userId}})).settings.profileVersion,undefined);
const expired=jwt.sign({sub:userId,v:row.tokenVersion,kind:'refresh'},process.env.JWT_SECRET,{expiresIn:-1});assert.equal((await call('/auth/refresh','POST',{refreshToken:expired})).code,2002);
await db.user.update({where:{id:userId},data:{tokenVersion:{increment:1}}});assert.equal((await call('/auth/refresh','POST',{refreshToken:expired})).code,2001);
const fresh=await call('/auth/login','POST',{code:'local:session-'+suffix});assert.equal((await call('/me/account','DELETE',{confirm:true},fresh.data.token)).code,0);assert.equal((await call('/auth/login','POST',{code:'local:session-'+suffix})).code,2001);
console.log('PASS real local HTTP/database: new profile, invalid avatar, missing avatar, persisted completion, repeated login, legacy no-backfill, expired/revoked refresh, deleted account rejection');
}finally{await db.$disconnect();}
