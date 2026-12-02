// Native simulator evidence with explicit fixture transport; no server deployment/writes.
const a=require('miniprogram-automator'),fs=require('node:fs'),assert=require('node:assert/strict');
const {dailyFortune,fortuneForCard}=require('../apps/api/dist/src/fortune');
const catalog=require('../packages/shared/src/fortune-v1.json');
(async()=>{
 const m=await a.connect({wsEndpoint:process.env.TEST_WECHAT_WS||'ws://127.0.0.1:9428'}),system=await m.systemInfo(),w=system.windowWidth;
 const dir='docs/implementation/daily-fortune-20261113';fs.mkdirSync(dir,{recursive:true});const checks=[],wait=ms=>new Promise(r=>setTimeout(r,ms));let mocked=false;
 async function ready(p){await wait(200);for(let i=0;i<150&&await p.data('loading');i++)await wait(100);assert(!await p.data('loading'),'load timeout');assert(!await p.data('error'),await p.data('error'));}
 let p=await m.reLaunch('/pages/home/index');await ready(p);const saved=await m.evaluate(()=>({cache:wx.getStorageInfoSync().keys.filter(k=>k.startsWith('cache:')).map(k=>[k,wx.getStorageSync(k)]),theme:getApp().globalData.theme,offline:getApp().globalData.offline}));
 const now=new Date(),f=dailyFortune('native-fixture',now,'2026-11-01T00:00:00+08:00');
 const cf=fortuneForCard('native-fixture',now,'2026-11-01T00:00:00+08:00',{fortuneDate:f.date,fortuneVersion:f.version,fortuneAt:f.issuedAt});
 const fixtures={'/me':await p.data('me'),'/records/today':{items:[]},'/daily/fortune':f,'/teams/mine':{pal:await p.data('team'),couple:null},'/me/timer':{serverNow:now.toISOString(),draft:await p.data('timer')||null},'/cards':{kind:'fortune',payload:{title:'今日吉便 · '+cf.name,text:cf.text,caption:cf.date+' · 娱乐小签'},scene:'00000000000000000000000000000000',appearance:{},code:{mock:true}},'/share/track':{ok:true}};
 const rect=async s=>{const e=await p.$(s);assert(e,s+' missing');return {...await e.offset(),...await e.size()}};
 try{
  await m.mockWxMethod('request',(options,fixtures)=>{const path=options.url.split('/api/v1')[1];getApp().globalData.__fortuneRequests=(getApp().globalData.__fortuneRequests||[]).concat([{path,data:options.data}]);if(getApp().globalData.__fortuneFail&&path==='/daily/fortune'){return {statusCode:503,data:{code:5000,message:'模拟加载失败'}};}const data=fixtures[path];return {statusCode:data===undefined?503:200,data:data===undefined?{code:5000,message:'测试桩未提供此接口'}:{code:0,data:JSON.parse(JSON.stringify(data))}};},fixtures);mocked=true;
  for(const theme of ['light','dark']){
   await m.evaluate(theme=>{getApp().globalData.theme=theme;getApp().globalData.offline=false;},theme);p=await m.reLaunch('/pages/home/index');await ready(p);
   for(const item of catalog.items){await m.evaluate(f=>{getCurrentPages().slice(-1)[0].acceptFortune(f);},{...f,...item});const card=await rect('.fortune'),title=await rect('.stage-copy'),speech=await rect('.speech'),hero=await rect('.home-stage');assert(title.left+title.width<=card.left,'title overlap');assert(card.top+card.height<speech.top,'speech overlap');assert(card.left+card.width<=hero.left+hero.width,'hero overflow');checks.push({theme,id:item.id,card});}
   for(const name of ['大吉','小吉']){const item=catalog.items.filter(x=>x.name===name).sort((a,b)=>b.text.length-a.text.length)[0];await m.evaluate(f=>{getCurrentPages().slice(-1)[0].acceptFortune(f);},{...f,...item});await m.screenshot({path:dir+'/'+w+'-'+theme+'-'+name+'.png'});}
  }
  // Inject a network failure; old content and its date stay visible, tap retries.
  await m.evaluate(f=>{const p=getCurrentPages().slice(-1)[0];p.acceptFortune(f);getApp().globalData.__fortuneFail=true;p.refreshFortune();},f);await wait(300);assert(await p.data('fortuneError'));assert.equal((await p.data('fortune')).text,f.text);await m.screenshot({path:dir+'/'+w+'-refresh-error.png'});
  await m.evaluate(()=>{getApp().globalData.__fortuneFail=false;});await (await p.$('.fortune')).tap();await wait(300);assert.equal(await p.data('fortuneError'),false);
  // Expire only the local timer: verifies active-page rollover without changing system time.
  await m.evaluate(()=>{const p=getCurrentPages().slice(-1)[0];p.setData({'fortune.nextRefreshAt':new Date(p.fortuneNow()-1).toISOString()});p.armFortune();});await wait(350);assert.equal((await p.data('fortune')).nextRefreshAt,f.nextRefreshAt);
  await m.evaluate(()=>{const p=getCurrentPages().slice(-1)[0];p.onHide();p.setData({'fortune.nextRefreshAt':new Date(p.fortuneNow()-1).toISOString()});p.onShow();});await ready(p);assert.equal((await p.data('fortune')).nextRefreshAt,f.nextRefreshAt);
  await (await p.$('.fortune')).tap();let card=await m.currentPage();for(let i=0;i<100&&card.path!=='pages/card/index';i++){await wait(100);card=await m.currentPage();}assert.equal(card.path,'pages/card/index');await ready(card);assert(await card.data('file'),'Canvas not generated');assert.equal((await card.data('card')).payload.text,f.text);await m.screenshot({path:dir+'/'+w+'-fortune-card.png'});
  const call=await m.evaluate(()=>getApp().globalData.__fortuneRequests.filter(r=>r.path==='/cards').slice(-1)[0]);assert.equal(call.data.fortuneDate,f.date);assert.equal(call.data.fortuneVersion,f.version);assert.equal(call.data.fortuneAt,f.issuedAt);
  checks.push({check:'injected failure retains dated sign; retry, active timer, foreground refresh, card reference and Canvas',passed:true});
  fs.writeFileSync(dir+'/'+w+'-native.json',JSON.stringify({width:w,scope:'Native simulator with explicit mock HTTP responses; no live new backend or real device verification',checks},null,2));console.log({width:w,checks:checks.length,passed:true});
 }finally{
  if(mocked)await m.restoreWxMethod('request');await m.evaluate(saved=>{wx.getStorageInfoSync().keys.filter(k=>k.startsWith('cache:')).forEach(k=>wx.removeStorageSync(k));saved.cache.forEach(([k,v])=>wx.setStorageSync(k,v));getApp().globalData.theme=saved.theme;getApp().globalData.offline=saved.offline;delete getApp().globalData.__fortuneFail;delete getApp().globalData.__fortuneRequests;},saved);await m.reLaunch('/pages/home/index');await m.disconnect();
 }
})().catch(e=>{console.error(e);process.exitCode=1});
