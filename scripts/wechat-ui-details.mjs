// UI regression only. Reads existing demo data; never submits records or edits teams.
import automator from 'miniprogram-automator';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const out=process.env.TEST_EVIDENCE_DIR||'docs/implementation/ui-details-20261112';
await fs.mkdir(out,{recursive:true});
const mp=await automator.connect({wsEndpoint:process.env.TEST_WECHAT_WS||'ws://127.0.0.1:9428'});
const system=await mp.systemInfo(),width=system.windowWidth,rows=[];let mocked=false;
const original=await mp.evaluate(()=>({theme:getApp().globalData.theme,reduceMotion:getApp().globalData.reduceMotion,result:getApp().globalData.result}));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function ready(p){await wait(200);for(let i=0;i<100;i++){if(!await p.data('loading'))return;await wait(100);}throw Error('load timeout '+p.path);}
async function invoke(component,name,...args){return mp.evaluate(({component,name,args})=>{const page=getCurrentPages().slice(-1)[0];const target=component?page.selectComponent(component):page;return target[name](...args);},{component,name,args});}
async function shot(name){await wait(120);await mp.screenshot({path:`${out}/${width}-${name}.png`});}
async function rects(p,selector){const els=await p.$$(selector);return Promise.all(els.map(async el=>{const [size,offset]=await Promise.all([el.size(),el.offset()]);return {...size,...offset};}));}
try{
 let teamPage=await mp.switchTab('/pages/team/index');await ready(teamPage);const originalTeam=await teamPage.data();assert(originalTeam.detail,'Existing demo team required');const team=originalTeam.detail.team,couple=originalTeam.teams.find(x=>x.type==='couple');
 const pages=JSON.parse(await fs.readFile('apps/miniapp/app.json','utf8')).pages.filter(route=>!process.env.UI_PAGES||process.env.UI_PAGES.split(',').includes(route.split('/')[1]));
 for(const theme of (process.env.UI_THEMES||'light,dark').split(',')){
  await mp.evaluate(theme=>Object.assign(getApp().globalData,{theme,reduceMotion:theme==='dark'}),theme);
  for(const route of (process.env.UI_FOCUS_ONLY?[]:pages)){
   const name=route.split('/')[1];const query=['report','competition','team-public'].includes(name)?'?id='+team.id:name==='couple'?'?id='+(couple?.id||team.id):name==='team-join'?'?code='+team.code:name==='card'?'?kind=team&id='+team.id:'';
   const p=await mp.reLaunch('/'+route+query);await ready(p);
   if(name==='result')await p.setData({result:{record:{shape:1},review:{text:'界面验收示例：今天也很顺。'},counted:true,streak:14,todayCount:1,power:456,achievements:[],teamImpact:null}});
   if(name.startsWith('ops')){
    await shot(theme+'-'+name+'-permission');
    const fixtures={ops:{items:[{id:'ui-only',status:'pending',targetType:'team_name',evidence:'界面验收示例队名',reason:'示例：含有需要复核的内容'}],resolutions:{}},'ops-commerce':{role:'admin',products:[{id:'ui-only',name:'界面验收示例商品',priceFen:600,active:false}],prices:{},orders:[{id:'ui-order',productId:'ui-only',amountFen:600,outTradeNo:'界面样例，不是实际交易',status:'delivered'}],refunds:[]},'ops-tasks':{items:[{key:'ui-only',kind:'maintenance',status:'retry',label:'界面验收示例：等待重试',attempts:2,nextRunLabel:'示例时间',error:'示例错误，不执行任务'}]}};
    await p.setData({...fixtures[name],error:'仅用于布局检查的示例数据，不执行操作',offline:true});
   }
   const buttons=await rects(p,'button.ui-action');const overflow=buttons.filter(b=>Number(b.width)>width||Number(b.left)<-1||Number(b.left)+Number(b.width)>width+1);
   assert.equal(overflow.length,0,name+' buttons exceed screen '+JSON.stringify(overflow));
   const smallButtons=buttons.filter(b=>Number(b.width)>0&&(Number(b.width)<43||Number(b.height)<43));assert.equal(smallButtons.length,0,name+' touch target below 44px '+JSON.stringify(smallButtons));
   rows.push({page:name,theme,width,smallButtons:smallButtons.length,error:await p.data('error'),buttons:buttons.length,overflow:0,source:name.startsWith('ops')?'UI fixture; original permission denial also captured':name==='result'?'UI fixture':name==='card'?'existing team card; scene generation only':'existing demo account'});
   await mp.callWxMethod('pageScrollTo',{scrollTop:0,duration:0});await shot(theme+'-'+name);if(process.env.UI_LAYOUT_AUDIT){await mp.callWxMethod('pageScrollTo',{scrollTop:100000,duration:0});await shot(theme+'-'+name+'-bottom');}await fs.writeFile(`${out}/matrix-${width}${process.env.UI_PAGES?'-targeted':''}.json`,JSON.stringify({system:{model:system.model,width,height:system.windowHeight},rows},null,2));console.log(width,theme,name,'buttons',buttons.length);
  }
  if(process.env.UI_SKIP_FOCUS)continue;
  const p=await mp.switchTab('/pages/team/index');await ready(p);const base=await p.data();
  const detail=structuredClone(base.detail);detail.team.name='轻轻松松快快乐乐小分队';detail.members[0].nickname='今天也想准点下班吃晚饭的超长昵称团子';
  detail.members.push({userId:'ui-private-fixture',nickname:'仅自己可见的队友',role:'member',todayRecorded:null,recordId:null,timeLabel:''});
  await p.setData({detail});await mp.pageScrollTo(330);await shot(theme+'-team-long');
  const names=await rects(p,'.member-name');assert(Number(names[0].width)>=140&&names.every(n=>Number(n.height)<=45),'nickname must keep useful width and at most two lines');
  await p.setData({detail:base.detail});await mp.callWxMethod('pageScrollTo',{scrollTop:0,duration:0});await wait(200);
  console.log('focus: menu',theme);await (await p.$('.club-banner button')).tap();for(let i=0;i<30&&!await p.data('uiDialog');i++)await wait(100);assert.equal((await p.data('uiDialog'))?.kind,'menu');await shot(theme+'-menu');await invoke(null,'uiCancel');assert(!await p.data('uiDialog'));
  console.log('focus: edit',theme);await invoke(null,'edit');await invoke(null,'uiInput',{detail:{value:'取消不会保存'}});await shot(theme+'-edit');await invoke(null,'uiCancel');assert.equal((await p.data('detail')).team.name,base.detail.team.name);
  // Failure responses are injected in the simulator; no write reaches the server.
  console.log('focus: failures',theme);await mp.mockWxMethod('request',{statusCode:503,data:{code:5000,message:'模拟断网，请再试一次'}});mocked=true;
  try{await invoke(null,'edit');await invoke(null,'uiInput',{detail:{value:'失败后保留名字'}});await invoke(null,'uiConfirm');assert.equal((await p.data('uiDialog')).value,'失败后保留名字');assert((await p.data('uiDialog')).error);await shot(theme+'-edit-failure');await invoke(null,'uiCancel');
   await invoke(null,'openReactions',{currentTarget:{dataset:{id:base.detail.members.find(x=>x.recordId)?.recordId||'ui-mocked-record'}}});await invoke(null,'react',{currentTarget:{dataset:{sticker:1}}});assert(await p.data('reactionRecord'));assert(!await p.data('uiFeedback'));await shot(theme+'-reaction-failure');await invoke(null,'closeReactions');
  }finally{if(mocked){await mp.restoreWxMethod('request');mocked=false;}}
  await p.setData({isOwner:false,detail:{...base.detail,members:base.detail.members}});assert.equal((await p.$$('.member-more')).length,0);await shot(theme+'-member-view');await p.setData({isOwner:base.isOwner});
  await p.setData({detail:null,teams:[]});await shot(theme+'-team-empty');
  console.log('focus: record',theme);const home=await mp.switchTab('/pages/home/index');await ready(home);await invoke(null,'open');await wait(250);const sheet=await home.$('#record-sheet');assert(sheet);await shot(theme+'-record');
  const sheetBefore=await sheet.data();const save=await sheet.$('.sheet-save');assert(save);const pos=await save.offset(),size=await save.size();assert(Number(pos.top)+Number(size.height)<=system.windowHeight+1,'save outside viewport');
  for(let shape=1;shape<=7;shape++){await invoke('#record-sheet','choose',{currentTarget:{dataset:{id:shape}}});assert.equal(await sheet.data('shape'),shape);}await invoke('#record-sheet','more');await shot(theme+'-record-details');await invoke(null,'close');await sheet.setData({shape:sheetBefore.shape,details:sheetBefore.details});
  await invoke(null,'celebrate','界面反馈示例 · 心意送到啦','hand');await shot(theme+'-feedback');
  await home.setData({offline:true,error:'模拟网络错误：输入和已有内容会保留',loading:false});await shot(theme+'-offline');await home.setData({offline:false,error:'',loading:true});await shot(theme+'-loading');await home.setData({loading:false});
 }
 console.log('UI matrix completed',width,rows.length,process.env.UI_SKIP_FOCUS?'page/theme checks; focus skipped':'page/theme checks; menus/cancel/failure/private/7 shapes/save bounds verified');
}finally{
 if(mocked)await mp.restoreWxMethod('request').catch(()=>{});
 await mp.evaluate(original=>Object.assign(getApp().globalData,original),original);
 await mp.switchTab('/pages/home/index');await mp.disconnect();
}
