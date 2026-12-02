// UI-only fixtures; all requests are mocked before navigation, never write production data.
import automator from 'miniprogram-automator';import fs from 'node:fs/promises';import vm from 'node:vm';
const out='docs/implementation/social-polish-20261114';await fs.mkdir(out,{recursive:true});
const preview=await fs.readFile('design-preview/preview.js','utf8');const context=vm.createContext({structuredClone,diaryPreview:()=>{}});
vm.runInContext(preview.slice(0,preview.indexOf('function evaluate'))+preview.slice(preview.indexOf(' states.team.replyPresets='),preview.indexOf(" $('#routes').innerHTML"))+';this.fixtures=states;',context);
const fixtures=JSON.parse(JSON.stringify(context.fixtures));fixtures.card.file='/assets/characters/hello.svg';
fixtures.buddies.items[0].nickname='今天也要轻轻松松的超长搭子昵称';fixtures.me.me.canRescue=true;fixtures.me.tier.code=2;
const mp=await automator.connect({wsEndpoint:process.env.TEST_WECHAT_WS||'ws://127.0.0.1:9444'});const sys=await mp.systemInfo(),width=sys.windowWidth;const rows=[];const wait=ms=>new Promise(r=>setTimeout(r,ms));
const prior=await mp.evaluate(()=>({token:wx.getStorageSync('token'),complete:getApp().globalData.profileComplete,auth:getApp().globalData.authenticated,theme:getApp().globalData.theme}));
const shot=async n=>{await wait(80);await mp.screenshot({path:`${out}/${width}-${n}.png`});};
try{await mp.mockWxMethod('request',{statusCode:503,data:{code:5000,message:'UI fixture: no server calls'}});await mp.evaluate(()=>{getApp().globalData.authenticated=true;getApp().globalData.profileComplete=true;wx.setStorageSync('token','ui-fixture-only');});
const pages=JSON.parse(await fs.readFile('apps/miniapp/app.json','utf8')).pages;
for(const theme of ['light','dark']){await mp.evaluate(t=>{getApp().globalData.theme=t;},theme);
 for(const route of pages.filter(r=>!process.env.UI_PAGES||process.env.UI_PAGES.split(',').includes(r.split('/')[1]))){const name=route.split('/')[1];await mp.callWxMethod('reLaunch',{url:'/'+route});await wait(250);const p=await mp.currentPage();if(p.path!==route)throw Error('Unexpected route '+p.path+' expected '+route);await p.setData({...fixtures[name],theme,loading:false,error:'',offline:false,busy:false});await wait(100);
 const buttons=[];for(const el of await p.$$('button')){const size=await el.size(),pos=await el.offset(),cl=await el.attribute('class');if(!size.width)continue;buttons.push({class:cl,...size,...pos});}
 const issues=buttons.filter(b=>b.left < -1||b.left+b.width>width+1||b.height<43);
 rows.push({page:name,theme,buttons,issues});await shot(theme+'-'+name);await mp.callWxMethod('pageScrollTo',{scrollTop:100000,duration:0});await shot(theme+'-'+name+'-bottom');console.log(width,theme,name,issues.length?'ISSUES '+JSON.stringify(issues):'ok');
 }
 if(process.env.UI_PAGES)continue;
 await mp.callWxMethod('reLaunch',{url:'/pages/login/index'});await wait(200);let p=await mp.currentPage();await p.setData({theme,signedIn:true,nickname:'今天也要轻轻松松的超长昵称',error:'',busy:false});await shot(theme+'-login-profile');await p.setData({busy:true});await shot(theme+'-login-loading');
 await mp.callWxMethod('reLaunch',{url:'/pages/home/index'});await wait(250);p=await mp.currentPage();await p.setData({...fixtures.home,theme,error:'',loading:false,sheet:true});await mp.evaluate(()=>{const p=getCurrentPages().slice(-1)[0];p.open();});await wait(200);const sheet=await p.$('#record-sheet');if(sheet){const save=await sheet.$('.sheet-save');rows.push({page:'record-sheet',theme,save:{...await save.size(),...await save.offset()}});}await shot(theme+'-record-sheet');
 await p.setData({sheet:false,uiDialog:{kind:'confirm',title:'确认操作',content:'这是较长的确认说明，用于检查窄屏换行与按钮对齐。',showCancel:true,cancelText:'暂时取消',confirmText:'确认并继续操作'}});await mp.evaluate(()=>{const t=getCurrentPages().slice(-1)[0].getTabBar();if(t)t.setData({hidden:true});});await shot(theme+'-confirm');
 await mp.callWxMethod('reLaunch',{url:'/pages/buddies/index'});await wait(200);p=await mp.currentPage();await p.setData({...fixtures.buddies,theme,error:'',loading:false,reactionRecord:'sample-record'});await shot(theme+'-reaction');
}
if(false){const prior=JSON.parse(await fs.readFile(`${out}/matrix-${width}.json`,'utf8'));rows.push(...prior.rows.filter(r=>!rows.some(n=>n.page===r.page&&n.theme===r.theme)));}
await fs.writeFile(`${out}/matrix-${width}.json`,JSON.stringify({source:'native simulator; UI fixtures; wx.request mocked; no business flow acceptance',system:sys,rows},null,2));
}finally{await mp.evaluate(p=>{wx.setStorageSync('token',p.token);Object.assign(getApp().globalData,{authenticated:p.auth,profileComplete:p.complete,theme:p.theme});},prior);await mp.restoreWxMethod('request');await mp.callWxMethod('reLaunch',{url:'/pages/login/index'});await mp.disconnect();}
