// Diagnostic only: reuse a named disposable capacity database, never count this as acceptance.
require('../apps/api/node_modules/reflect-metadata');
const {Db}=require('../apps/api/dist/src/db');
const jwt=require('../apps/api/node_modules/jsonwebtoken');
const {spawn}=require('node:child_process'),fs=require('node:fs'),{randomUUID}=require('node:crypto');
const db=new Db(),output=process.env.PROFILE_OUTPUT||'/evidence/profile';let child;
(async()=>{
 if(!new URL(process.env.DATABASE_URL).pathname.startsWith('/perf_'))throw Error('Disposable DB required');
 fs.mkdirSync(output,{recursive:true});await db.onModuleInit();
 const users=await db.user.findMany({where:{openid:{startsWith:'perf:'}},take:1000});
 const tokens=users.map(u=>jwt.sign({sub:u.id,v:u.tokenVersion,kind:'access'},process.env.JWT_SECRET,{expiresIn:'1h'}));
 child=spawn(process.execPath,[...(process.env.PROFILE_CPU==='false'?[]:['--cpu-prof','--cpu-prof-dir='+output,'--cpu-prof-name=api.cpuprofile']),'apps/api/dist/src/main.js'],{env:{...process.env,PORT:'3101'},stdio:['ignore',fs.openSync(output+'/api.log','w'),fs.openSync(output+'/errors.log','w')]});
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 for(let n=0;n<60;n++){try{if((await fetch('http://127.0.0.1:3101/health')).ok)break;}catch{}await delay(500);}
 if(!(await fetch('http://127.0.0.1:3101/health')).ok)throw Error('Diagnostic API did not become healthy');
 const pending=[],samples=[],start=performance.now(),routes=['/me','/records','/teams/mine','/hall/overview'];let readIndex=0,writeIndex=0;
 const mode=process.env.PROFILE_MODE||'mixed';
 const qps=Number(process.env.PROFILE_WRITE_QPS||5),seconds=Number(process.env.PROFILE_SECONDS||20);
 for(let n=0;n<seconds*qps;n++){
  await delay(Math.max(0,start+n*1000/qps-performance.now()));
  for(let j=0;j<(mode==='write'?1:mode==='read'?5:6);j++){const write=mode==='write'||(mode==='mixed'&&j===5),i=write?writeIndex++:readIndex++,t=performance.now();pending.push(fetch('http://127.0.0.1:3101/api/v1'+(write?'/records':routes[(i+Math.floor(i/1000))%4]),{method:write?'POST':'GET',headers:{Authorization:'Bearer '+tokens[i%tokens.length],'Content-Type':'application/json','Idempotency-Key':randomUUID()},...(write?{body:JSON.stringify({shape:1})}:{}),signal:AbortSignal.timeout(30000)}).then(async r=>{await r.arrayBuffer();samples.push({route:write?'/records':routes[(i+Math.floor(i/1000))%4],write,status:r.status,ms:performance.now()-t});}).catch(()=>samples.push({route:write?'/records':routes[(i+Math.floor(i/1000))%4],write,status:0,ms:performance.now()-t})));}
 }
 await Promise.all(pending);fs.writeFileSync(output+'/samples.json',JSON.stringify(samples));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{child?.kill('SIGTERM');await db.onModuleDestroy();});
