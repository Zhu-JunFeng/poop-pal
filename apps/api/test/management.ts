import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Db} from '../src/db';
import {Wechat} from '../src/wechat';
import {Growth} from '../src/growth';
import {Notify} from '../src/notify';
import {Teams} from '../src/teams';
import {TeamOperations} from '../src/team-operations';
const db=new Db(), wx=new Wechat(db), growth=new Growth(), teams=new Teams(db,growth,new Notify(wx)), operations=new TeamOperations(teams);
async function main(){
 assert(process.env.DATABASE_URL?.includes('schema=management_'),'Use isolated management schema');await db.onModuleInit();
 const run=randomUUID().slice(0,8),now=new Date('2026-11-11T12:00:00+08:00');
 const users=await Promise.all([0,1,2].map(i=>db.user.create({data:{openid:'manage:'+run+':'+i,inviteCode:'m'+run+i,lastActiveAt:i?now:null}})));
 const [owner,first,second]=users;
 const team=await db.team.create({data:{name:'交接验证队',type:'pal',ownerId:owner.id,code:run,codeExpireAt:new Date(+now+86400000),crestSeed:1}});
 for(let i=0;i<users.length;i++)await db.teamMember.create({data:{teamId:team.id,userId:users[i].id,type:'pal',role:i?'member':'owner',joinedAt:new Date(+now-(20-i)*86400000)}});
 const status=(id:string)=>db.$transaction(tx=>operations.leadership(tx,team.id,id,now));
 assert.equal((await status(first.id)).canClaim,false); // unknown is not inactive
 await db.user.update({where:{id:owner.id},data:{lastActiveAt:new Date(+now-30*86400000+1)}});assert.equal((await status(first.id)).canClaim,false);
 await db.user.update({where:{id:owner.id},data:{lastActiveAt:new Date(+now-30*86400000)}});assert.equal((await status(first.id)).canClaim,true);assert.equal((await status(second.id)).canClaim,false);
 await assert.rejects(db.$transaction(tx=>operations.claim(tx,team.id,second,{confirm:true},now)));
 await db.user.update({where:{id:owner.id},data:{lastActiveAt:now}});assert.equal((await status(first.id)).canClaim,false);
 await db.user.update({where:{id:owner.id},data:{lastActiveAt:new Date(+now-31*86400000)}});
 await assert.rejects(db.$transaction(tx=>operations.claim(tx,team.id,first,{confirm:false},now)));
 await db.$transaction(tx=>operations.claim(tx,team.id,first,{confirm:true},now));
 assert.equal((await db.team.findUniqueOrThrow({where:{id:team.id}})).ownerId,first.id);
 assert.equal(await db.teamMember.count({where:{teamId:team.id,leftAt:null,role:'owner'}}),1);
 await assert.rejects(db.$transaction(tx=>operations.claim(tx,team.id,first,{confirm:true},now)));
 assert.equal(await db.auditLog.count({where:{action:'team.inactive_handover',targetId:team.id}}),1);
 console.log(JSON.stringify({run,passed:11,scenarios:['unknown activity not presumed','30-day exact boundary','earliest eligible member','recent owner return cancels eligibility','explicit consent','single owner','repeat cannot transfer again','audit once']},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.onModuleDestroy());
