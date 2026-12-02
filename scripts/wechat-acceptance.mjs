// Official WeChat simulator acceptance; local adapter + isolated accounts only.
import automator from 'miniprogram-automator';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const output=(process.env.TEST_EVIDENCE_DIR||'docs/implementation/native-ui');
await fs.mkdir(output,{recursive:true});
const mp=await automator.connect({wsEndpoint:process.env.TEST_WECHAT_WS||'ws://127.0.0.1:9421'});
const checks=[]; const mocks=[];const account='sim_'+randomUUID().slice(0,8);
async function until(fn,label){const end=Date.now()+20000;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,150));}throw Error('Timed out: '+label);}
async function ready(p){await until(async()=> (await p.data('loading')) === false,'page load');assert.equal(await p.data('error'),'');return p;}
async function pageAt(path){await until(async()=>(await mp.currentPage())?.path===path,path);return ready(await mp.currentPage());}
async function shot(name){await mp.screenshot({path:`${output}/${name}.png`});}
const backup=await mp.evaluate(()=>{const keys=wx.getStorageInfoSync().keys.filter(k=>k.startsWith('cache:')||['token','refreshToken','localAccount','theme','reduceMotion','personaDraft'].includes(k));return keys.map(k=>[k,wx.getStorageSync(k)]);});
try {
 await mp.evaluate(name=>{wx.getStorageInfoSync().keys.filter(k=>k.startsWith('cache:')||['token','refreshToken','personaDraft'].includes(k)).forEach(k=>wx.removeStorageSync(k));wx.setStorageSync('localAccount',name);getApp().globalData.result=null;getApp().globalData.theme='light';getApp().globalData.offline=false;},account);
 let p=await ready(await mp.reLaunch('/pages/home/index'));
 await until(async()=>await p.data('me.todayCount')===0,'fresh account home');assert.equal(await p.data('me.todayCount'),0);checks.push('native login and home');
 console.log('record button',await (await p.$('.record-button')).size());await shot('home-isolated');
 await mp.evaluate(()=>getCurrentPages().slice(-1)[0].startTimer());await until(async()=>!!await p.data('timer.id'),'timer started');const timerId=await p.data('timer.id');
 p=await ready(await mp.reLaunch('/pages/home/index'));assert.equal(await p.data('timer.id'),timerId);assert.equal(await p.data('me.todayCount'),0);
 await mp.evaluate(()=>getCurrentPages().slice(-1)[0].finishTimer());await until(async()=>!!await p.data('timer.endedAt'),'timer ended');await shot('timer-ended-native');checks.push('timer persists across relaunch; ending does not save record');
 await until(async()=>await p.$('#record-sheet'),'sheet mounted');const sheet=await p.$('#record-sheet');await until(async()=>await sheet.$('.choice'),'record choices');
 assert.equal((await sheet.$$('.choice')).length,7);assert.equal(await mp.evaluate(()=>getCurrentPages().slice(-1)[0].getTabBar().data.hidden),true);assert.equal(Number((await (await sheet.$('.close-button')).size()).width),44);await shot('record-native');
 await (await sheet.$('[data-id="6"]')).tap();await (await sheet.$('.sheet-footer .primary')).tap();p=await pageAt('pages/result/index');assert.equal(await p.data('result.record.shape'),6);assert.equal(typeof await p.data('result.record.durationS'),'number');checks.push('seven choices and real timed record save');await shot('result-native');
 await (await p.$('.stack .primary')).tap();p=await pageAt('pages/card/index');await until(async()=>!!await p.data('file')||!!await p.data('error'),'card image');assert.equal(await p.data('error'),'');assert(await p.data('file'));checks.push('native Canvas record image');await shot('card-native');
 
 await mp.mockWxMethod('saveImageToPhotosAlbum',{errMsg:'saveImageToPhotosAlbum:fail auth deny'});mocks.push('saveImageToPhotosAlbum');
 await mp.mockWxMethod('previewImage',options=>{getApp().globalData.__previewSeen=options.urls;options.success&&options.success({});});mocks.push('previewImage');
 await mp.evaluate(()=>{getApp().globalData.offline=true;getCurrentPages().slice(-1)[0].setData({offline:true});});
 await (await p.$('.primary')).tap();await until(async()=>!!await mp.evaluate(()=>getApp().globalData.__previewSeen),'failed save preview');checks.push('offline save failure opens preview (mocked device API)');
 await mp.evaluate(()=>{getApp().globalData.offline=false;delete getApp().globalData.__previewSeen;});
 for(const method of mocks.splice(0))await mp.restoreWxMethod(method);

 p=await ready(await mp.navigateTo('/pages/history/index'));assert.equal(await p.data('items[0].shapeCode'),'icecream');checks.push('history persisted shape');await shot('history-native');
 
 p=await ready(await mp.switchTab('/pages/team/index'));assert(await p.$('.empty-party'));await shot('team-empty-native');
 p=await ready(await mp.navigateTo('/pages/team-create/index'));await (await p.$('input')).input('原生蹲友测试队');await (await p.$('.primary')).tap();p=await pageAt('pages/team/index');await until(async()=>!!await p.data('detail'),'created team');
 const team=await p.data('detail.team');checks.push('create team native UI');await shot('team-native');
 p=await ready(await mp.switchTab('/pages/hall/index'));assert(await p.data('hall'));checks.push('hall real API');await shot('hall-native');
 p=await ready(await mp.navigateTo('/pages/report/index?id='+team.id));assert((await (await p.$('.empty')).text()).includes('周日20点'));checks.push('new team report empty state');await shot('report-empty-native');
 p=await ready(await mp.navigateTo('/pages/test/index'));for(let i=0;i<8;i++){await (await p.$('.option')).tap();if(i<7)await until(async()=>await p.data('index')===i+1,'next quiz question');}
 p=await pageAt('pages/persona/index');assert(await p.data('result.typeName'));checks.push('native eight question quiz');await shot('persona-native');
 p=await ready(await mp.navigateTo('/pages/test/index?version=persona-12-v1'));assert.equal((await p.data('questions')).length,12);
 for(let i=0;i<12;i++){await (await p.$('.option')).tap();if(i<11)await until(async()=>await p.data('index')===i+1,'next v2 question');}
 p=await pageAt('pages/persona/index');assert.equal(await p.data('result.version'),'persona-12-v1');await shot('persona-v2-native');await (await p.$('.primary')).tap();p=await pageAt('pages/card/index');await until(async()=>!!await p.data('file')||!!await p.data('error'),'v2 card');assert.equal(await p.data('error'),'');assert.equal(await p.data('card.payload.result.version'),'persona-12-v1');checks.push('12-question versioned personality and native card');
 p=await ready(await mp.navigateTo('/pages/settings/index'));await (await p.$('[data-format="json"]')).tap();await until(async()=>!!await p.data('exportFile'),'raw export file');
 const exported=await mp.evaluate(()=>JSON.parse(wx.getFileSystemManager().readFileSync(getCurrentPages().slice(-1)[0].data.exportFile,'utf8')));assert.equal(exported.records.length,1);assert.equal(exported.records[0].shape,6);checks.push('native JSON export download');await shot('export-native');
 const token=await mp.evaluate(()=>wx.getStorageSync('token'));
 async function localApi(path,body,bearer=token){const r=await fetch((process.env.TEST_API_BASE||'http://127.0.0.1:3100/api/v1')+path,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+bearer,'Idempotency-Key':randomUUID()},body:JSON.stringify(body)});const data=await r.json();assert.equal(r.status,200,path+': '+data.message);return data.data;}
 const friend=await localApi('/auth/login',{code:'local:'+account+'_friend'},'');await localApi('/teams/join',{code:team.code},friend.token);const friendRecord=await localApi('/records',{shape:5},friend.token);
 p=await ready(await mp.switchTab('/pages/team/index'));await mp.evaluate(id=>getCurrentPages().slice(-1)[0].openReactions({currentTarget:{dataset:{id}}}),friendRecord.record.id);await until(async()=>!!await p.$('.reaction-sheet input'),'text reply input');
 const gridWidth=Number((await (await p.$('.reaction-grid')).size()).width);for(const button of await p.$$('.reaction-grid button'))assert(Number((await button.size()).width)<=gridWidth/4);
 await (await p.$('.reaction-sheet input')).input('[risk]');await until(async()=>await p.data('replyText')==='[risk]','review input synchronized');await mp.evaluate(async()=>await getCurrentPages().slice(-1)[0].sendText());await until(async()=>!(await p.data('busy')),'review rejected');assert.equal(await p.data('replyText'),'[risk]');assert.equal(await p.data('reactionRecord'),friendRecord.record.id);
 await (await p.$('.reaction-sheet input')).input('今天也稳稳的');await until(async()=>await p.data('replyText')==='今天也稳稳的','reply input synchronized');await new Promise(resolve=>setTimeout(resolve,2100));await shot('text-reply-native');await (await p.$('.reaction-sheet .primary')).tap();await until(async()=>await p.data('reactionRecord')==='','text reply sent');checks.push('native text review rejection retains input and retry succeeds');
 const friendLink=await localApi('/buddies/link',{},friend.token);
 p=await ready(await mp.navigateTo('/pages/buddies/index?scene='+friendLink.scene));assert(await p.data('invitation'));await shot('buddy-invite-native');await (await p.$('.paper .primary')).tap();await until(async()=>await p.data('invitationDone')===true&&!await p.data('busy'),'buddy acceptance');assert((await p.data('items')).some(x=>x.status==='active'));checks.push('native buddy invitation preview and explicit acceptance');
 await mp.evaluate(()=>getCurrentPages().slice(-1)[0].inviteCard());p=await pageAt('pages/card/index');await until(async()=>!!await p.data('file')||!!await p.data('error'),'buddy card');assert.equal(await p.data('error'),'');assert.equal(await p.data('card.kind'),'buddy');await shot('buddy-card-native');
 for(const query of ['kind=fortune','kind=achievement&id=A01']){p=await ready(await mp.navigateTo('/pages/card/index?'+query));await until(async()=>!!await p.data('file')||!!await p.data('error'),'independent card');assert.equal(await p.data('error'),'');assert(await p.data('file'));}checks.push('native buddy, fortune and earned medal Canvas cards');
 p=await ready(await mp.navigateTo('/pages/settings/index'));await mp.evaluate(()=>{const p=getCurrentPages().slice(-1)[0];p.theme({detail:{value:true}});p.motion({detail:{value:true}});});await until(async()=>!(await p.data('busy')),'settings saved');
 p=await ready(await mp.switchTab('/pages/home/index'));assert.equal(await p.data('theme'),'dark');assert.equal(await p.data('reduceMotion'),true);assert(Number((await (await p.$('.mascot-touch')).size()).width)>200);await shot('home-dark-native');await (await p.$('.record-button')).tap();await until(async()=>await p.data('sheet'),'dark sheet');await shot('record-dark-native');checks.push('dark theme and reduced motion');
 await fs.writeFile(`${output}/simulator-checks.json`,JSON.stringify({account,checks},null,2));
} finally {
 for(const method of mocks)await mp.restoreWxMethod(method);
 await mp.evaluate(saved=>{wx.getStorageInfoSync().keys.filter(k=>k.startsWith('cache:')||['token','refreshToken','localAccount','theme','reduceMotion','personaDraft'].includes(k)).forEach(k=>wx.removeStorageSync(k));saved.forEach(([k,v])=>wx.setStorageSync(k,v));getApp().globalData.theme=wx.getStorageSync('theme')||'light';getApp().globalData.reduceMotion=!!wx.getStorageSync('reduceMotion');getApp().globalData.result=null;},backup);
 await mp.reLaunch('/pages/home/index');await mp.disconnect();
}
console.log({account,passed:checks.length,checks});
