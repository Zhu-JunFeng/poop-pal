// Diagnostic only. All writes are rolled back in a named disposable performance DB.
require('../apps/api/node_modules/reflect-metadata');
const {Db}=require('../apps/api/dist/src/db'),{Teams}=require('../apps/api/dist/src/teams'),{Growth}=require('../apps/api/dist/src/growth'),{Records}=require('../apps/api/dist/src/records'),{Notify}=require('../apps/api/dist/src/notify'),{Wechat}=require('../apps/api/dist/src/wechat'),{lockRecord}=require('../apps/api/dist/src/record-lock');
const assert=require('node:assert/strict');
const db=new Db();let queries=0;
db.$on('query',()=>queries++);
(async()=>{
 assert.equal(process.env.APP_ENV,'local');assert.equal(process.env.WX_MOCK,'true');assert(new URL(process.env.DATABASE_URL).pathname.startsWith('/perf_'));
 await db.onModuleInit();
 const user=await db.user.findFirstOrThrow({where:{openid:{startsWith:'perf:'},memberships:{some:{leftAt:null}},achievements:{none:{code:'A01'}}}});
 const growth=new Growth(),wx=new Wechat(db),teams=new Teams(db,growth,new Notify(wx)),records=new Records(growth,teams,wx);
 let stages=[];
 for(const [object,name] of [[growth,'evaluate'],[teams,'score'],[teams,'relay'],[teams,'boss']]){
  const original=object[name].bind(object);object[name]=async(...args)=>{const begin=performance.now(),before=queries;const result=await original(...args);stages.push({phase:name,ms:performance.now()-begin,queries:queries-before});return result;};
 }
 for(let iteration=0;iteration<5;iteration++){
  stages=[];const marker={},begin=performance.now(),before=queries;
  try{await db.$transaction(async tx=>{const state={},lockStart=performance.now(),lockQueries=queries;const u=await lockRecord(tx,user.id,state);stages.push({phase:'lock',ms:performance.now()-lockStart,queries:queries-lockQueries});await records.create(tx,u,{shape:1},new Date(),false,true,state.teams);throw marker;},{timeout:20000});}catch(e){if(e!==marker)throw e;}
  console.log(JSON.stringify({iteration,totalMs:performance.now()-begin,queries:queries-before,stages}));
 }
})().catch(e=>{console.error(e.name);process.exitCode=1;}).finally(()=>db.onModuleDestroy());
