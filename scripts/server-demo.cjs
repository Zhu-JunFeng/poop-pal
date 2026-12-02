// Authorized demo dataset only; existing demo edits are preserved on rerun.
require('../apps/api/node_modules/reflect-metadata');
const assert=require('node:assert/strict');
assert.equal(process.env.APP_ENV,'local');assert.equal(process.env.WX_MOCK,'true');
assert.equal(process.env.SERVER_DEMO_SEED,'approved');
assert.equal(new URL(process.env.DATABASE_URL).pathname,'/tongtong_demo');
const {Db}=require('../apps/api/dist/src/db');
const {Wechat}=require('../apps/api/dist/src/wechat');
const {Growth}=require('../apps/api/dist/src/growth');
const {Teams}=require('../apps/api/dist/src/teams');
const {Notify}=require('../apps/api/dist/src/notify');
const {Records}=require('../apps/api/dist/src/records');
const {dayKeyOf,weekKeyOf,addDays,dayStart}=require('../apps/api/dist/src/domain');
const db=new Db(),wechat=new Wechat(db),growth=new Growth(),teams=new Teams(db,growth,new Notify(wechat)),records=new Records(growth,teams,wechat);
const marker='seed:server-demo:v1';
async function main(){
 await db.onModuleInit();
 const now=new Date(),today=dayKeyOf(now),first=addDays(today,-14),joined=dayStart(addDays(first,-1));
 const result=await db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261112, 42)`;
  const existing=await tx.config.findUnique({where:{key:marker}});if(existing)return {reused:true,...existing.value};
  // Refuse to graft fabricated history into a database already used for testing.
  assert.equal(await tx.record.count(),0,'Seed only an empty demo database');
  await tx.config.update({where:{key:'seasonAnchor'},data:{value:weekKeyOf(first)}});
  const names=['通通体验官','小熊不加班','困困选手','今天很顺','早起小团','慢慢来','好运加载中','一只小卷','轻装上阵','下班第一名','芝士团子','神秘蹲友'];
  const users=[];
  for(let i=0;i<names.length;i++)users.push(await tx.user.create({data:{openid:'local:party-demo-'+String(i+1).padStart(2,'0'),nickname:names[i]+'·测试',inviteCode:'MOCK'+String(i+1).padStart(3,'0'),createdAt:joined,lastActiveAt:now}}));
  await tx.user.create({data:{openid:'local:party-empty',nickname:'空白体验号·测试',inviteCode:'MOCKNEW'}});
  const squads=[];
  for(let i=0;i<3;i++){
   const t=await tx.team.create({data:{name:['顺风小队·测试','早鸟小队·测试','摸鱼小队·测试'][i],type:'pal',ownerId:users[i*4].id,code:'MOCKTEAM'+i,codeExpireAt:new Date(+now+30*86400000),crestSeed:14+i,createdAt:joined}});squads.push(t);
   for(let j=0;j<4;j++)await tx.teamMember.create({data:{teamId:t.id,userId:users[i*4+j].id,type:'pal',role:j===0?'owner':'member',joinedAt:joined}});
   await teams.assign(tx,t.id,joined);
  }
  const couple=await tx.team.create({data:{name:'一起轻松·测试',type:'couple',ownerId:users[0].id,code:'MOCKLOVE',codeExpireAt:new Date(+now+30*86400000),crestSeed:28,anniversary:joined,createdAt:joined}});squads.push(couple);
  for(let i=0;i<2;i++)await tx.teamMember.create({data:{teamId:couple.id,userId:users[i].id,type:'couple',role:i===0?'owner':'member',joinedAt:joined}});
  await teams.assign(tx,couple.id,joined);
  for(const i of [1,2])await tx.buddy.create({data:{aUser:users[0].id,bUser:users[i].id,status:'active',createdAt:joined,acceptedAt:joined}});
  for(let offset=0;offset<=14;offset++){
   const day=addDays(first,offset);
   for(let i=0;i<users.length;i++){
    if((i>=4&&(offset+i)%4===0)||(offset===14&&i===0))continue;
    const stamp=new Date(Math.min(+dayStart(day)+(4*60+10+i*5)*60000,+now-5*60000));
    if(dayKeyOf(stamp)!==day)continue;
    const user=await tx.user.findUniqueOrThrow({where:{id:users[i].id}});
    await records.create(tx,user,{shape:1+(offset+i)%7,feeling:1+(i%5),durationS:offset%4===0?null:offset%4===1?0:120+i*10,note:i===0?'这是演示记录，可自由体验修改':null},stamp);
   }
   if(day<today){await teams.settle(tx,day,new Date(+dayStart(addDays(day,1))+60000));if(weekKeyOf(day)!==weekKeyOf(addDays(day,1)))await teams.weekly(tx,weekKeyOf(day),dayStart(addDays(day,1)));}
  }
  const own=await tx.record.findFirst({where:{userId:users[0].id},orderBy:{ts:'desc'}});
  await tx.reaction.create({data:{recordId:own.id,fromUser:users[1].id,toUser:users[0].id,text:'今天也稳稳的',createdAt:now}});
  for(const t of squads)await growth.report(tx,t.id,now);
  await teams.snapshot(tx,now,true);
  const summary={version:'server-demo-v1',createdAt:now.toISOString(),mainAccount:'party-demo-01',emptyAccount:'party-empty',users:13,teams:squads.length,records:await tx.record.count(),reports:await tx.weeklyReport.count()};
  await tx.config.create({data:{key:marker,value:summary}});return {reused:false,...summary};
 },{timeout:120000,maxWait:10000});
 await teams.syncRedis();console.log(JSON.stringify(result,null,2));
}
main().catch(error=>{console.error(error.name+': '+error.message);process.exitCode=1;}).finally(()=>db.onModuleDestroy());
