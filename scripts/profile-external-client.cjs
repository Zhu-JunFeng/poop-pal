// Diagnostic client only. Server code/resources stay on the original host.
const fs=require('node:fs'),assert=require('node:assert/strict'),jwt=require('../apps/api/node_modules/jsonwebtoken'),{randomUUID}=require('node:crypto');
(async()=>{
 const base=process.env.PROFILE_API_BASE,output=process.env.PROFILE_OUTPUT,rows=JSON.parse(fs.readFileSync(process.env.PROFILE_USERS_FILE,'utf8'));
 assert.equal(new URL(base).hostname,'127.0.0.1');assert.equal(rows.length,1000);assert(process.env.PROFILE_JWT_SECRET);
 const tokens=rows.map(u=>jwt.sign({sub:u.id,v:u.tokenVersion,kind:'access'},process.env.PROFILE_JWT_SECRET,{expiresIn:'1h'}));
 const check=await fetch(base+'/me',{headers:{Authorization:'Bearer '+tokens[0]}});assert(check.ok);assert.equal((await check.json()).data.user.id,rows[0].id);
 const samples=[],pending=[],routes=['/me','/records','/teams/mine','/hall/overview'],start=performance.now();let readIndex=0,writeIndex=0;
 const seconds=Number(process.env.PROFILE_SECONDS||10),qps=20;
 for(let n=0;n<seconds*qps;n++){
  const due=start+n*1000/qps;await new Promise(r=>setTimeout(r,Math.max(0,due-performance.now())));
  for(let j=0;j<6;j++){
   const write=j===5,index=write?writeIndex++:readIndex++,route=write?'/records':routes[(index+Math.floor(index/1000))%4],at=performance.now();
   pending.push(fetch(base+route,{method:write?'POST':'GET',headers:{Authorization:'Bearer '+tokens[index%1000],'Content-Type':'application/json',...(write?{'Idempotency-Key':randomUUID()}:{})},...(write?{body:JSON.stringify({shape:1})}:{}),signal:AbortSignal.timeout(30000)}).then(async r=>{await r.arrayBuffer();samples.push({write,route,status:r.status,ms:performance.now()-at,latencyMs:performance.now()-due});}).catch(()=>samples.push({write,route,status:0,ms:performance.now()-at,latencyMs:performance.now()-due})));
  }
 }
 await Promise.all(pending);fs.mkdirSync(output,{recursive:true});fs.writeFileSync(output+'/samples.json',JSON.stringify(samples));
 const times=samples.map(s=>s.latencyMs).sort((a,b)=>a-b);fs.writeFileSync(output+'/result.json',JSON.stringify({diagnostic:true,node:process.version,client:'local Mac over SSH loopback tunnel',requests:samples.length,errors:samples.filter(s=>s.status!==200).length,p50:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)],elapsedMs:performance.now()-start},null,2));
 console.log(fs.readFileSync(output+'/result.json','utf8'));
})().catch(e=>{console.error(e.name,e.message);process.exitCode=1;});
