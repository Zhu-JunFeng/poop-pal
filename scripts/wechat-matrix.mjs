import automator from 'miniprogram-automator';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
const output=process.env.TEST_EVIDENCE_DIR,base=process.env.TEST_API_BASE;
assert(output&&base&&process.env.DATABASE_URL?.includes('/acceptance?'),'Dedicated acceptance environment required');
const {PrismaClient}=createRequire(new URL('../apps/api/package.json',import.meta.url))('@prisma/client');
const db=new PrismaClient(),mp=await automator.connect({wsEndpoint:process.env.TEST_WECHAT_WS||'ws://127.0.0.1:9421'}),rows=[];
const pages=JSON.parse(await fs.readFile('apps/miniapp/app.json','utf8')).pages;
async function until(fn){for(let n=0;n<150;n++){if(await fn())return;await new Promise(r=>setTimeout(r,100));}throw Error('page timeout');}
async function api(path,body,token,method='POST'){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID(),...(token?{Authorization:'Bearer '+token}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)})});const x=await r.json();assert.equal(r.status,200,path+': '+x.message);return x.data;}
let mocked=false;
try{
 const system=await mp.systemInfo();
 for(const theme of ['light','dark']){
  const u=await api('/auth/login',{code:'local:matrix_'+randomUUID().slice(0,8)});
  await api('/me/profile',{nickname:'今天也要轻轻松松的队友'},u.token,'PATCH');
  await db.operator.create({data:{userId:u.user.id,role:'admin'}});
  const pal=(await api('/teams',{name:'全页面验证队',type:'pal'},u.token)).team;
  const couple=(await api('/teams',{name:'双人空队伍',type:'couple'},u.token)).team;
  const result=await api('/records',{shape:1,durationS:0},u.token);
  await api('/persona/submit',{answers:Array(8).fill(0)},u.token);
  await mp.evaluate(({u,theme,result})=>{wx.clearStorageSync();wx.setStorageSync('token',u.token);wx.setStorageSync('refreshToken',u.refreshToken);Object.assign(getApp().globalData,{theme,reduceMotion:true,offline:false,result});},{u,theme,result});
  for(const route of pages){
   const short=route.split('/')[1];
   const query=['report','competition','team-public'].includes(short)?'?id='+pal.id:short==='couple'?'?id='+couple.id:short==='card'?'?kind=record&id='+result.record.id:short==='team-join'?'?code='+pal.code:'';
   const p=await mp.reLaunch('/'+route+query);await until(async()=>await p.data('loading')===false);
   const error=await p.data('error');
   // A one-person team has no public ranking entry yet: explicit not-found is expected.
   if(short==='team-public')assert(error);else assert.equal(error,'',route);
   const row={route,theme,width:system.windowWidth,normal:short==='team-public'?'expected not-found':'pass',errorState:'not applicable',offlineState:'not applicable'};
   await mp.screenshot({path:`${output}/matrix-${system.windowWidth}-${theme}-${short}.png`});
   const status=await p.$('#page-status');
   if(status&&short!=='team-join'){
    await mp.evaluate(()=>getCurrentPages().slice(-1)[0].setData({loading:true}));
    await until(async()=>!!await status.$('.skeleton'));
    await mp.evaluate(()=>getCurrentPages().slice(-1)[0].setData({loading:false}));
    row.loadingState='rendered skeleton via state fixture';
   }
   if(!['result','test','team-join'].includes(short)){
    await mp.mockWxMethod('request',{statusCode:503,data:{code:5000,message:'验收注入：服务暂时不可用'}});mocked=true;
    await mp.evaluate(()=>{wx.getStorageInfoSync().keys.filter(k=>k.startsWith('cache:')).forEach(k=>wx.removeStorageSync(k));getCurrentPages().slice(-1)[0].reload();});
    await until(async()=>await p.data('loading')===false);assert(await p.data('error'),route+' must expose load failure');row.errorState='simulated HTTP 503 pass';
    await mp.restoreWxMethod('request');mocked=false;
    await mp.evaluate(()=>{getApp().globalData.offline=true;const p=getCurrentPages().slice(-1)[0];p.setData({offline:true});p.reload();});
    await until(async()=>await p.data('loading')===false);assert(await p.data('error'),route+' offline must not masquerade as empty success');row.offlineState='explicit offline/no cache pass';
    await mp.evaluate(()=>{getApp().globalData.offline=false;});
   }
   rows.push(row);await fs.writeFile(output+'/matrix.json',JSON.stringify({system:{model:system.model,width:system.windowWidth,height:system.windowHeight},rows},null,2));
  }
  const p=await mp.reLaunch('/pages/home/index');await until(async()=>await p.data('loading')===false);
  const before=await api('/records',undefined,u.token,'GET');
  await (await p.$('.mascot-touch')).tap();
  assert.equal((await api('/records',undefined,u.token,'GET')).count,before.count);
  await mp.evaluate(()=>getCurrentPages().slice(-1)[0].open());
  await until(async()=>await p.$('#record-sheet'));
  const sheet=await p.$('#record-sheet');assert.equal((await sheet.$$('.choice')).length,7);
  for(let shape=1;shape<=7;shape++){await (await sheet.$(`.choice[data-id="${shape}"]`)).tap();await until(async()=>await sheet.data('shape')===shape);}
  await mp.evaluate(()=>getCurrentPages().slice(-1)[0].selectComponent('#record-sheet').setData({details:true,note:'长文本验证'.repeat(8),duration:'0'}));
  const bounds=await mp.evaluate(()=>new Promise(resolve=>getCurrentPages().slice(-1)[0].selectComponent('#record-sheet').createSelectorQuery().select('.sheet-footer .primary').boundingClientRect(resolve).exec()));
  assert(bounds.top>=0&&bounds.bottom<=system.windowHeight,'Save button outside viewport');
  await mp.screenshot({path:`${output}/matrix-${system.windowWidth}-${theme}-sheet.png`});
  rows.push({route:'record-sheet',theme,width:system.windowWidth,sevenShapes:true,saveBounds:bounds,mascotNoRecord:true});
 }
 await fs.writeFile(output+'/matrix.json',JSON.stringify({rows,passed:true},null,2));
}finally{if(mocked)await mp.restoreWxMethod('request');await db.$disconnect();await mp.disconnect();}
console.log({pages:pages.length,rows:rows.length});
