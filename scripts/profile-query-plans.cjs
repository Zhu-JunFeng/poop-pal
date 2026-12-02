// Keep SQL and parameters in memory only; output aggregate planner timings.
require('../apps/api/node_modules/reflect-metadata');
const assert=require('node:assert/strict');
const {Db}=require('../apps/api/dist/src/db'),{batchedRead}=require('../apps/api/dist/src/batched-reads'),{growthReads}=require('../apps/api/dist/src/growth-reads'),{TeamReads}=require('../apps/api/dist/src/team-reads'),{dayKeyOf}=require('../apps/api/dist/src/domain');
const db=new Db();let captured=[],capture=false;db.$on('query',e=>{if(capture)captured.push({query:e.query,params:e.params});});
(async()=>{
 assert.equal(process.env.APP_ENV,'local');assert(new URL(process.env.DATABASE_URL).pathname.startsWith('/perf_'));await db.onModuleInit();
 const m=await db.teamMember.findFirstOrThrow({where:{leftAt:null}}),u=await db.user.findUniqueOrThrow({where:{id:m.userId}}),now=new Date();
 for(const [name,run] of [['hall',()=>batchedRead(db,'/hall/overview',{},u,now)],['growth',()=>growthReads(db,u.id,dayKeyOf(now))],['team',()=>new TeamReads().scoreInputs(db,m.teamId,dayKeyOf(now))]]){
  captured=[];capture=true;await run();capture=false;
  for(const q of captured){
   const params=JSON.parse(q.params).map(v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d:/.test(v)?new Date(v):v);
   const plan=await db.$queryRawUnsafe('EXPLAIN (ANALYZE,FORMAT JSON) '+q.query,...params);const data=plan[0]['QUERY PLAN'][0];
   console.log(JSON.stringify({name,cost:data.Plan['Total Cost'],planningMs:data['Planning Time'],executionMs:data['Execution Time'],jit:data.JIT||null}));
  }
 }
})().catch(e=>{console.error(e.name,e.code||'');process.exitCode=1;}).finally(()=>db.onModuleDestroy());
