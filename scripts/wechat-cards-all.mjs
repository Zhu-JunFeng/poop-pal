import automator from 'miniprogram-automator';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../apps/api/package.json',import.meta.url)),{PrismaClient}=require('@prisma/client');
const {dayKeyOf,weekKeyOf,addDays,dayStart}=require('@tongtong/shared');
const db=new PrismaClient(),base=process.env.TEST_API_BASE,output=process.env.TEST_EVIDENCE_DIR;
assert(process.env.DATABASE_URL.includes('/acceptance?'));
const mp=await automator.connect({wsEndpoint:process.env.TEST_WECHAT_WS}),checks=[];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<200;i++){if(await fn())return;await delay(100);}throw Error('Canvas timeout');}
async function api(path,body,token){const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID(),...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});const x=await r.json();assert.equal(r.status,200,path+': '+x.message);return x.data;}
try{
 const run=randomUUID().slice(0,8),u=await api('/auth/login',{code:'local:cards_'+run}),friend=await api('/auth/login',{code:'local:cards_b_'+run});
 const pal=(await api('/teams',{type:'pal',name:'卡片验收小队'},u.token)).team;await api('/teams/join',{code:pal.code},friend.token);
 const couple=(await api('/teams',{type:'couple',name:'双人卡片验收'},u.token)).team;await api('/teams/join',{code:couple.code},friend.token);await api('/teams/'+couple.id+'/approve',{userId:friend.user.id,accept:true},u.token);
 const record=await api('/records',{shape:6},u.token);await api('/records',{shape:5},friend.token);
 await api('/persona/submit',{answers:Array(8).fill(0)},u.token);
 const report=await api('/me/reports/personal',{kind:'annual',period:String(new Date().getFullYear())},u.token);
 // Eligibility fixtures are explicit. Organic rank/medal eligibility is covered by backend suites.
 const old=new Date(Date.now()-14*86400000),week=addDays(weekKeyOf(dayKeyOf(new Date())),-7);
 await db.team.update({where:{id:pal.id},data:{createdAt:old}});
 await db.teamMember.updateMany({where:{teamId:pal.id},data:{joinedAt:old}});
 await db.user.update({where:{id:u.user.id},data:{power:100}});
 await db.teamWeekly.create({data:{teamId:pal.id,weekKey:week,points:100,multiplier:1,rank:1,settled:true}});
 await db.record.create({data:{userId:u.user.id,shape:1,ts:new Date(+dayStart(week)+3600000),dayKey:week,counted:true,review:'原生卡片历史样本',reviewId:1}});
 await mp.evaluate(u=>{wx.clearStorageSync();wx.setStorageSync('token',u.token);wx.setStorageSync('refreshToken',u.refreshToken);Object.assign(getApp().globalData,{offline:false,theme:'light'});},u);
 await delay(61000-Date.now()%60000);
 const kinds=[['record',record.record.id],['team',pal.id],['report',pal.id],['persona'],['buddy'],['fortune'],['achievement','A01'],['tier'],['champion',pal.id],['couple',couple.id],['personal',report.id]];
 for(const [kind,id] of kinds){
  const started=Date.now(),p=await mp.reLaunch('/pages/card/index?kind='+kind+(id?'&id='+id:''));
  await until(async()=>!!await p.data('file')||!!await p.data('error'));assert.equal(await p.data('error'),'');assert.equal(await p.data('card.kind'),kind);
  const size=await mp.evaluate(()=>new Promise((resolve,reject)=>wx.getImageInfo({src:getCurrentPages().slice(-1)[0].data.file,success:r=>resolve({width:r.width,height:r.height}),fail:reject})));
  assert.equal(size.width,1500);assert(size.height>=1800);
  await mp.screenshot({path:output+'/card-all-'+kind+'.png'});checks.push({kind,...size,scope:'Native Canvas with explicit eligibility fixtures; no real QR code or album save'});
  await fs.writeFile(output+'/all-card-checks.json',JSON.stringify({checks},null,2));
  await delay(Math.max(0,7200-(Date.now()-started)));
 }
}finally{await db.$disconnect();await mp.disconnect();}
console.log({passed:checks.length});
