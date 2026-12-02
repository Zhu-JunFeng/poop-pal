const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),fs=require('node:fs');
const jwt=require('../apps/api/node_modules/jsonwebtoken');
const {PrismaClient}=require('../apps/api/node_modules/@prisma/client');
const db=new PrismaClient(),base=process.env.TEST_API_BASE,checks=[];
async function call(path,method='GET',body,token){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID(),...(token?{Authorization:'Bearer '+token}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)})});const data=await r.json();assert.equal(typeof data.code,'number');assert.equal(typeof data.message,'string');assert.equal(data.requestId,r.headers.get('x-request-id'));return {status:r.status,...data};}
async function main(){
 assert(base&&process.env.DATABASE_URL.includes('/acceptance?'));
 const a=(await call('/auth/login','POST',{code:'local:contract_'+randomUUID().slice(0,8)})).data;
 assert(await db.user.findUnique({where:{id:a.user.id}}));
 assert.equal((await call('/me','GET',undefined,'invalid')).status,401);
 assert.equal((await call('/me','GET',undefined,a.refreshToken)).status,401);
 const expired=jwt.sign({sub:a.user.id,v:0,kind:'access'},process.env.JWT_SECRET,{expiresIn:-1});
 assert.equal((await call('/me','GET',undefined,expired)).code,2002);checks.push('invalid/wrong-kind/expired access token and requestId envelope');
 const refreshed=await call('/auth/refresh','POST',{refreshToken:a.refreshToken});assert.equal(refreshed.status,200);
 assert.equal((await call('/me','GET',undefined,refreshed.data.token)).status,200);
 assert.equal((await call('/auth/refresh','POST',{refreshToken:a.token})).status,401);checks.push('refresh grants usable access; access token cannot act as refresh');
 for(const body of [{shape:8},{shape:1,durationS:-1}])assert.equal((await call('/records','POST',body,a.token)).status,400);
 assert.equal((await call('/records','POST',{shape:1,ts:new Date(Date.now()+60000).toISOString()},a.token)).status,409);
 assert.equal(await db.record.count({where:{userId:a.user.id}}),0);checks.push('invalid shape, negative duration and future time rejected without write');
 await db.user.update({where:{id:a.user.id},data:{tokenVersion:{increment:1}}});
 assert.equal((await call('/me','GET',undefined,a.token)).status,401);assert.equal((await call('/auth/refresh','POST',{refreshToken:a.refreshToken})).status,401);checks.push('version revocation immediately blocks access and refresh');
 const b=(await call('/auth/login','POST',{code:'local:limit_'+randomUUID().slice(0,8)})).data;
 if(Date.now()%60000>45000)await new Promise(resolve=>setTimeout(resolve,61000-Date.now()%60000));
 const reads=await Promise.all(Array.from({length:65},()=>call('/me','GET',undefined,b.token)));
 assert(reads.every(r=>[200,429].includes(r.status)));const limited=reads.some(r=>r.status===429);
 assert(limited);checks.push('authenticated read rate limit remains enforced');
 const writes=await Promise.all(Array.from({length:25},()=>call('/records','POST',{shape:99},b.token)));
 assert(writes.every(r=>[400,429].includes(r.status)));const writesLimited=writes.some(r=>r.status===429);
 assert(writesLimited);checks.push('authenticated write rate limit remains enforced independently');
 fs.writeFileSync(process.env.CONTRACT_OUTPUT,JSON.stringify({at:new Date().toISOString(),passed:checks.length,checks},null,2));console.log({passed:checks.length,checks});
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
