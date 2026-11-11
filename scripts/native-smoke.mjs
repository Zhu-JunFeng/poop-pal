// Runs the real native page controllers against the local API. This is not a WeChat renderer.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const root=path.resolve('apps/miniapp'), cache=new Map(), storage=new Map();
const account='native_'+randomUUID().slice(0,8);
storage.set('localAccount',account);
const app={globalData:{theme:'light',reduceMotion:false,offline:false,result:null}};
let definition, navigation='';
const wx={
 getStorageSync:k=>storage.get(k),setStorageSync:(k,v)=>storage.set(k,v),removeStorageSync:k=>storage.delete(k),getStorageInfoSync:()=>({keys:[...storage.keys()]}),
 request:async o=>{try{const r=await fetch(o.url,{method:o.method,headers:{'Content-Type':'application/json',...o.header},body:o.method==='GET'?undefined:JSON.stringify(o.data)});o.success({statusCode:r.status,data:await r.json()});}catch(e){o.fail(e);}},
 stopPullDownRefresh(){},setNavigationBarColor(){},setBackgroundColor(){},showToast(){},
 navigateTo:o=>navigation=o.url,switchTab:o=>navigation=o.url
};
function load(file){file=path.resolve(file);if(!file.endsWith('.js'))file+='.js';if(cache.has(file))return cache.get(file).exports;const module={exports:{}};cache.set(file,module);vm.runInNewContext(fs.readFileSync(file,'utf8'),{module,exports:module.exports,require:n=>load(path.resolve(path.dirname(file),n)),Page:d=>definition=d,Component:d=>definition=d,getApp:()=>app,getCurrentPages:()=>[],wx,Date,Promise,setTimeout,clearTimeout,setInterval,clearInterval,Uint8Array},{filename:file});return module.exports;}
function instance(file){cache.delete(path.join(root,file)+'.js');load(path.join(root,file));const d=definition;return {...d,...d.methods,data:structuredClone(d.data),query:{},setData(patch){Object.assign(this.data,patch);},triggerEvent(){}};}
async function reload(p){await p.reload();assert.equal(p.data.error,'');}
const home=instance('pages/home/index');await reload(home);assert.equal(home.data.me.todayCount,0);
const sheet=instance('components/record-sheet/index');sheet.data.shape=6;sheet.data.duration='0';await sheet.save();assert.equal(sheet.data.error,'');assert.equal(navigation,'/pages/result/index');
const result=instance('pages/result/index');await reload(result);assert.equal(result.data.shape.code,'icecream');
await reload(home);assert.equal(home.data.me.todayCount,1);
const history=instance('pages/history/index');await reload(history);assert.equal(history.data.items[0].shapeCode,'icecream');assert.equal(history.data.items[0].durationS,0);
for(const route of ['team','hall','me','buddies','medals','settings'])await reload(instance(`pages/${route}/index`));
const {request}=load(path.join(root,'utils/request'));
const team=await request('/teams','POST',{name:'原生联调队',type:'pal'});
const teamPage=instance('pages/team/index');await reload(teamPage);assert(teamPage.data.detail);assert.equal(teamPage.data.detail.team.id,team.team.id);
const report=instance('pages/report/index');report.query={id:team.team.id};await reload(report);
const quiz=instance('pages/test/index');for(let i=0;i<8;i++)quiz.answer({currentTarget:{dataset:{value:0}}});
const persona=instance('pages/persona/index');await reload(persona);assert(persona.data.result.typeName);
const card=await request('/cards','POST',{kind:'record',id:app.globalData.result.record.id});assert.equal(card.payload.shape,6);assert.equal(card.code.mock,true);
await reload(home);app.globalData.offline=true;await reload(home);assert.equal(home.data.me.todayCount,1);
console.log(`Native controllers + real local API passed: ${account}; record/result/history/team/hall/me/buddies/medals/settings/report/quiz/persona/card/offline cache. No WeChat rendering or device claims.`);
