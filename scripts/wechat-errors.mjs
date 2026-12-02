import automator from 'miniprogram-automator';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
if(process.env.APP_ENV!=='local'||process.env.WX_MOCK!=='true')throw Error('Local fixtures only');
const mp=await automator.connect({wsEndpoint:process.env.TEST_WECHAT_WS||'ws://127.0.0.1:9421'}),run='errors_'+randomUUID().slice(0,8),checks=[];
const saved=await mp.evaluate(()=>({values:wx.getStorageInfoSync().keys.filter(key=>key.startsWith('cache:')||['token','refreshToken','localAccount'].includes(key)).map(key=>[key,wx.getStorageSync(key)]),theme:getApp().globalData.theme,offline:getApp().globalData.offline}));
const mocked=new Set();
async function mock(method,value){await mp.mockWxMethod(method,value);mocked.add(method);}
async function restore(method){if(mocked.has(method)){await mp.restoreWxMethod(method);mocked.delete(method);}}
async function until(predicate){const end=Date.now()+20000;while(Date.now()<end){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,150));}throw Error('UI timeout');}
async function api(path,body,token,method='POST'){const response=await fetch((process.env.TEST_API_BASE||'http://127.0.0.1:3100/api/v1')+path,{method,headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID(),...(token?{Authorization:'Bearer '+token}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)})});const result=await response.json();assert.equal(response.status,200,result.message);return result.data;}
async function open(path){const screen=await mp.reLaunch(path);await until(async()=>await screen.data('loading')===false);assert.equal(await screen.data('error'),'');return screen;}
try{
 const account=await api('/auth/login',{code:'local:'+run});
 await api('/me/profile',{nickname:'今天也要轻轻松松的队友'},account.token,'PATCH');
 await mp.evaluate(account=>{wx.getStorageInfoSync().keys.filter(key=>key.startsWith('cache:')).forEach(key=>wx.removeStorageSync(key));wx.setStorageSync('token',account.token);wx.setStorageSync('refreshToken',account.refreshToken);getApp().globalData.offline=false;getApp().globalData.theme='light';},account);
 let screen=await open('/pages/home/index');await mp.evaluate(()=>getCurrentPages().slice(-1)[0].open());
 await until(async()=>!!await screen.$('#record-sheet'));
 await mp.evaluate(()=>{const sheet=getCurrentPages().slice(-1)[0].selectComponent('#record-sheet');sheet.setData({shape:4,note:'断网后保留的输入',duration:'0',feeling:2,details:true});});
 await mock('request',{statusCode:503,data:{code:5000,message:'服务暂时不可用，请稍后重试'}});
 await mp.evaluate(()=>getCurrentPages().slice(-1)[0].selectComponent('#record-sheet').save());
 await until(async()=>!!await mp.evaluate(()=>getCurrentPages().slice(-1)[0].selectComponent('#record-sheet').data.error));
 const retained=await mp.evaluate(()=>{const sheet=getCurrentPages().slice(-1)[0].selectComponent('#record-sheet');return {data:sheet.data,key:sheet._key};});
 assert.equal(retained.data.note,'断网后保留的输入');assert.equal(retained.data.shape,4);assert.equal(retained.data.duration,'0');assert.equal(retained.data.feeling,2);assert.equal(retained.data.busy,false);assert.equal(await screen.data('sheet'),true);
 assert.equal((await api('/records',undefined,account.token,'GET')).count,0);checks.push('failed record preserves all input and creates no record');
 const sheet=await screen.$('#record-sheet');await until(async()=>{const message=await sheet.$('.sheet-footer .error');return message&&(await message.text()).includes('服务暂时不可用');});checks.push('save error remains beside reachable save button outside scrollable fields');
 await mp.screenshot({path:(process.env.TEST_EVIDENCE_DIR||'docs/implementation/native-ui')+'/record-network-error.png'});
 await restore('request');await mp.evaluate(()=>getCurrentPages().slice(-1)[0].selectComponent('#record-sheet').save());
 await until(async()=>(await mp.currentPage()).path==='pages/result/index');
 const history=await api('/records',undefined,account.token,'GET');assert.equal(history.count,1);assert.equal(history.items[0].durationS,0);assert.equal(history.items[0].note,'断网后保留的输入');checks.push('service recovery saves retained input exactly once with zero duration');
 screen=await open('/pages/home/index');await mp.evaluate(()=>{getApp().globalData.offline=true;getCurrentPages().slice(-1)[0].setData({offline:true});getCurrentPages().slice(-1)[0].reload();});
 await until(async()=>await screen.data('loading')===false);assert.equal(await screen.data('error'),'');assert.equal(await screen.data('offline'),true);assert.equal(await screen.data('me.todayCount'),1);checks.push('offline home displays cached data with offline state');
 await mp.screenshot({path:(process.env.TEST_EVIDENCE_DIR||'docs/implementation/native-ui')+'/home-offline.png'});
 await mp.evaluate(()=>{wx.getStorageInfoSync().keys.filter(key=>key.startsWith('cache:')).forEach(key=>wx.removeStorageSync(key));getCurrentPages().slice(-1)[0].reload();});await until(async()=>await screen.data('loading')===false);assert(await screen.data('error'));checks.push('offline without cache shows error rather than fake empty success');
 await mp.evaluate(()=>{getApp().globalData.offline=false;getCurrentPages().slice(-1)[0].setData({offline:false});});
 const team=await api('/teams',{name:'错误流程验证队',type:'pal'},account.token),buddy=await api('/auth/login',{code:'local:'+run+'_buddy'});await api('/teams/join',{code:team.team.code},buddy.token);const record=await api('/records',{shape:1},buddy.token);
 screen=await open('/pages/team/index');await mp.evaluate(id=>getCurrentPages().slice(-1)[0].openReactions({currentTarget:{dataset:{id}}}),record.record.id);
 await mock('showToast',options=>{getApp().globalData.__errorToast=options.title;options.success&&options.success({});});
 await mock('request',{statusCode:503,data:{code:5000,message:'服务暂时不可用，请稍后重试'}});
 await mp.evaluate(()=>getCurrentPages().slice(-1)[0].react({currentTarget:{dataset:{sticker:1}}}));await until(async()=>await screen.data('busy')===false);
 assert.equal(await screen.data('reactionRecord'),record.record.id);assert.notEqual(await mp.evaluate(()=>getApp().globalData.__errorToast),'心意送到啦');assert.equal((await api('/records/'+record.record.id+'/reactions',undefined,account.token,'GET')).items.length,0);checks.push('failed sticker keeps picker open and never reports success');
 await restore('request');await mp.evaluate(()=>getCurrentPages().slice(-1)[0].react({currentTarget:{dataset:{sticker:1}}}));await until(async()=>await screen.data('reactionRecord')==='');assert.equal(await mp.evaluate(()=>getApp().globalData.__errorToast),'心意送到啦');checks.push('sticker retry confirms success only after server acceptance');
 await fs.writeFile((process.env.TEST_EVIDENCE_DIR||'docs/implementation/native-ui')+'/error-checks.json',JSON.stringify({run,checks,scope:'WeChat simulator; injected HTTP 503 response and explicit offline state, not real device network'},null,2));
}finally{
 await restore('request');await restore('showToast');
 await mp.evaluate(saved=>{wx.getStorageInfoSync().keys.filter(key=>key.startsWith('cache:')||['token','refreshToken','localAccount'].includes(key)).forEach(key=>wx.removeStorageSync(key));saved.values.forEach(([key,value])=>wx.setStorageSync(key,value));getApp().globalData.theme=saved.theme;getApp().globalData.offline=saved.offline;delete getApp().globalData.__errorToast;},saved);
 await mp.reLaunch('/pages/home/index');await mp.disconnect();
}
console.log({run,passed:checks.length,checks});
