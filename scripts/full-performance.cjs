// Target-runtime capacity evidence; only a disposable performance schema is allowed.
require('../apps/api/node_modules/reflect-metadata');
const {Db}=require('../apps/api/dist/src/db');
const {Teams}=require('../apps/api/dist/src/teams');
const {Growth}=require('../apps/api/dist/src/growth');
const {Notify}=require('../apps/api/dist/src/notify');
const {Wechat}=require('../apps/api/dist/src/wechat');
const {SettlementRunner}=require('../apps/api/dist/src/settlement-runner');
const {dayKeyOf}=require('../apps/api/dist/src/domain');
const jwt=require('../apps/api/node_modules/jsonwebtoken');
const {randomUUID}=require('node:crypto');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const db=new Db(); let server;
const output=process.env.PERFORMANCE_OUTPUT||'/evidence/performance';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  const url=new URL(process.env.DATABASE_URL);
  assert.equal(process.env.APP_ENV,'local'); assert.equal(process.env.WX_MOCK,'true');
  assert(url.pathname.startsWith('/perf_'),'Named disposable database required');
  assert(url.searchParams.get('schema').startsWith('performance_'));
  await db.onModuleInit(); fs.mkdirSync(output,{recursive:true});
  assert.equal(await db.record.count(),0,'Fresh isolated schema required');
  const run=randomUUID(),now=new Date(),old=new Date(+now-15*86400000);
  const users=Array.from({length:1000},(_,i)=>({id:randomUUID(),openid:`perf:${run}:${i}`,inviteCode:`pf${run.slice(0,8)}${i}`,createdAt:old,lastActiveAt:now,lastRecordDay:dayKeyOf(new Date(+now-86400000)),streak:14,maxStreak:14,power:42}));
  await db.user.createMany({data:users});
  const records=users.flatMap((u,i)=>Array.from({length:14},(_,d)=>{const ts=new Date(+old+(d+1)*86400000);return {userId:u.id,ts,dayKey:dayKeyOf(ts),shape:i%7+1,review:'容量验收历史样本',reviewId:1,counted:true};}));
  for(let i=0;i<records.length;i+=500)await db.record.createMany({data:records.slice(i,i+500)});
  const teams=new Teams(db,new Growth(),new Notify(new Wechat(db)));
  for(let i=0;i<100;i++){
    const team=await db.team.create({data:{name:`容量测试${i}`,type:'pal',ownerId:users[i*4].id,code:`perf${run.slice(0,8)}${i}`,codeExpireAt:new Date(+now+86400000),crestSeed:i,createdAt:old}});
    await db.teamMember.createMany({data:users.slice(i*4,i*4+4).map((u,j)=>({teamId:team.id,userId:u.id,type:'pal',role:j?'member':'owner',joinedAt:old}))});
    await db.$transaction(tx=>teams.assign(tx,team.id,now));
  }
  // Historical fixtures use the real settlement algorithm before measuring steady traffic.
  // The first cold-backlog run remains separate evidence; no synthetic job-completed flags.
  console.log('Settling historical fixtures through SettlementRunner');
  await new SettlementRunner(db,teams).run(now,()=>{},30);
  await db.$transaction(tx=>teams.snapshot(tx,now,true),{timeout:60000});
  await teams.syncRedis();
  const tokens=users.map(u=>jwt.sign({sub:u.id,v:0,kind:'access'},process.env.JWT_SECRET,{expiresIn:'1h'}));
  if(process.env.PERF_READY_FILE){
    console.log('Fixtures ready; waiting for other verification work to finish');
    const deadline=Date.now()+900000;
    while(!fs.existsSync(process.env.PERF_READY_FILE)){assert(Date.now()<deadline,'Capacity readiness gate timed out');await delay(1000);}
  }
  server=spawn(process.execPath,['apps/api/dist/src/main.js'],{env:{...process.env,PORT:'3101'},stdio:['ignore',fs.openSync(output+'/api.log','w'),fs.openSync(output+'/api-errors.log','w')]});
  const base='http://127.0.0.1:3101';
  for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok)break;}catch{}await delay(100);}
  assert((await fetch(base+'/health')).ok);
  const routes=['/me','/records','/teams/mine','/hall/overview'];
  const writeQps=Number(process.env.PERF_WRITE_QPS||20),seconds=Number(process.env.PERF_SECONDS||300),warmupSeconds=Number(process.env.PERF_WARMUP_SECONDS||30);
  const samples=[],warmup=[],pending=new Set(); let readIndex=0,writeIndex=0,aborted=null;
  async function request(path,write,index,due,measured){
    const started=performance.now(); let status=0;
    try{const response=await fetch(base+'/api/v1'+path,{method:write?'POST':'GET',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+tokens[index%1000],'Content-Type':'application/json',...(write?{'Idempotency-Key':randomUUID()}:{})},...(write?{body:JSON.stringify({shape:index%7+1})}:{})});status=response.status;await response.arrayBuffer();}catch{}
    (measured?samples:warmup).push({route:path,write,status,latencyMs:performance.now()-due,serviceMs:performance.now()-started});
  }
  async function load(seconds,measured){
    const start=performance.now();
    for(let tick=0;tick<seconds*writeQps;tick++){
      if(fs.existsSync(output+'/STOP')){aborted='Operator/resource guard STOP';break;}
      if(pending.size>2400){aborted='More than 20 seconds of queued requests; protecting existing services';break;}
      const due=start+tick*1000/writeQps;await delay(Math.max(0,due-performance.now()));
      for(let j=0;j<6;j++){
        const write=j===5,index=write?writeIndex++:readIndex++,route=write?'/records':routes[(index+Math.floor(index/1000))%4];
        const task=request(route,write,index,due,measured);pending.add(task);task.finally(()=>pending.delete(task));
      }
    }
    // Keep the 30-second warmup and measured phase contiguous. Waiting for warmup
    // backlog here would quietly grant extra recovery time before measurement.
    if(!aborted)await delay(Math.max(0,start+seconds*1000-performance.now()));
    if(measured||aborted)await Promise.all(pending);
    return performance.now()-start;
  }
  console.log(`Dataset ready: 1000 users, 100 teams, 14000 records; warming ${warmupSeconds}s`);
  const warmupMs=await load(warmupSeconds,false);
  console.log(`Measuring ${writeQps*5} read QPS + ${writeQps} write QPS for ${seconds}s`);
  const elapsedMs=aborted?0:await load(seconds,true);
  const stats=rows=>{const a=rows.map(x=>x.latencyMs).sort((a,b)=>a-b),q=p=>a.length?Number(a[Math.min(a.length-1,Math.floor(a.length*p))].toFixed(2)):null;return {count:a.length,errors:rows.filter(x=>x.status!==200).length,p50Ms:q(.5),p95Ms:q(.95),p99Ms:q(.99)};};
  const byRoute=Object.fromEntries([...new Set(samples.map(s=>(s.write?'POST ':'GET ')+s.route))].map(key=>[key,stats(samples.filter(s=>(s.write?'POST ':'GET ')+s.route===key))]));
  const result={run,at:new Date().toISOString(),node:process.version,dataset:{users:1000,teams:100,initialRecords:14000},target:{readQps:100,writeQps:20,warmupSeconds:30,seconds:300,p95Ms:200},warmup:{...stats(warmup),elapsedMs:warmupMs},elapsedMs,actualQps:samples.length/(elapsedMs/1000),read:stats(samples.filter(s=>!s.write)),write:stats(samples.filter(s=>s.write)),byRoute,statuses:samples.reduce((a,s)=>(a[s.status]=(a[s.status]||0)+1,a),{}),aborted,scope:'Server isolated fixtures; local WeChat adapter; rate limits unchanged; latency includes scheduling delay'};
  result.target={readQps:writeQps*5,writeQps,warmupSeconds,seconds,p95Ms:200};
  result.capacityRun=writeQps===20&&seconds===300&&warmupSeconds===30;
  // Preserve completed raw samples even if the database verification itself fails.
  fs.writeFileSync(output+'/warmup-samples.json',JSON.stringify(warmup));
  fs.writeFileSync(output+'/samples.json',JSON.stringify(samples));
  fs.writeFileSync(output+'/result.json',JSON.stringify({...result,passed:false,verificationPending:true},null,2));
  const tasks=await db.backgroundTask.findMany({select:{kind:true,status:true,attempts:true,leaseUntil:true}});
  const failedTasks=tasks.filter(t=>['failed','retry'].includes(t.status)||(t.status==='running'&&t.leaseUntil&&+t.leaseUntil<Date.now()));
  const recordsAfter=await db.record.count();
  const overLimit=await db.$queryRaw`SELECT count(*)::int AS users FROM (SELECT user_id,day_key FROM record WHERE counted=true GROUP BY user_id,day_key HAVING count(*)>3) bad`;
  result.integrity={recordsAfter,expectedRecords:14000+warmup.filter(s=>s.write).length+samples.filter(s=>s.write).length,overLimit:Number(overLimit[0].users)};
  result.background={maintenanceObserved:tasks.some(t=>t.kind==='maintenance'),failures:failedTasks.map(t=>({kind:t.kind,status:t.status,attempts:t.attempts})),tasks:tasks.map(t=>({kind:t.kind,status:t.status,attempts:t.attempts}))};
  result.passed=!aborted&&recordsAfter===result.integrity.expectedRecords&&result.integrity.overLimit===0&&failedTasks.length===0&&(!result.capacityRun||result.background.maintenanceObserved)&&warmup.length===warmupSeconds*writeQps*6&&warmup.every(x=>x.status===200)&&samples.length===seconds*writeQps*6&&Object.values(byRoute).every(x=>x.errors===0&&x.p95Ms<200);
  fs.writeFileSync(output+'/warmup-samples.json',JSON.stringify(warmup));
  fs.writeFileSync(output+'/samples.json',JSON.stringify(samples));fs.writeFileSync(output+'/result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));assert(result.passed,'Capacity acceptance failed; evidence retained');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
 if(server&&server.exitCode===null&&server.signalCode===null)await new Promise(resolve=>{
  const timer=setTimeout(()=>{console.error('Test API exceeded shutdown grace; force killed');server.kill('SIGKILL');},5000);
  server.once('exit',()=>{clearTimeout(timer);resolve();});server.kill('SIGTERM');
 });
 await db.onModuleDestroy();
});
