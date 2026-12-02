const {createRequire}=require('module'),fs=require('fs'),assert=require('assert/strict'),a=createRequire(process.cwd()+'/package.json')('miniprogram-automator');
(async()=>{const mp=await a.connect({wsEndpoint:'ws://127.0.0.1:9428'}),checks=[];let mocked=false;const delay=ms=>new Promise(r=>setTimeout(r,ms));const invoke=(method,...args)=>mp.evaluate(({method,args})=>getCurrentPages().slice(-1)[0][method](...args),{method,args});const state=()=>mp.evaluate(()=>{const p=getCurrentPages().slice(-1)[0];return p.data;});
async function ready(){for(let i=0;i<100;i++){const d=await state();if(!d.loading)return d;await delay(100);}throw Error('page load timeout');}
try{
 for(const page of ['test','team-join']){await mp.reLaunch('/pages/'+page+'/index');await ready();await invoke('onPullDownRefresh');assert.equal((await state()).error,'');checks.push(page+': pull refresh does not throw');}
 await mp.reLaunch('/pages/settings/index');let original=await ready();assert.equal(original.error,'');
 await mp.evaluate(()=>getCurrentPages().slice(-1)[0].setData({nickname:'未保存昵称·界面验收',birthday:'11-13'}));
 await mp.mockWxMethod('request',{statusCode:503,data:{code:5000,message:'界面验收：模拟保存失败'}});mocked=true;
 await invoke('toggle',{currentTarget:{dataset:{field:'noteVisible'}},detail:{value:!original.settings.noteVisible}});
 assert.equal((await state()).settings.noteVisible,original.settings.noteVisible);checks.push('failed switch restored');
 await invoke('visibility',{detail:{value:original.visibility===0?1:0}});assert.equal((await state()).visibility,original.visibility);checks.push('failed visibility restored');
 await mp.restoreWxMethod('request');mocked=false;
 const settings={...original.settings,noteVisible:!original.settings.noteVisible};
 await mp.mockWxMethod('request',{statusCode:200,data:{code:0,message:'ok',data:{settings}}});mocked=true;
 await invoke('toggle',{currentTarget:{dataset:{field:'noteVisible'}},detail:{value:settings.noteVisible}});
 const d=await state();assert.equal(d.nickname,'未保存昵称·界面验收');assert.equal(d.birthday,'11-13');assert.equal(d.settings.noteVisible,settings.noteVisible);checks.push('simulated success preserves unsaved profile');
 await mp.restoreWxMethod('request');mocked=false;
 await invoke('onHide');await invoke('celebrate','不得显示的迟到反馈');assert(!(await state()).uiFeedback);checks.push('hidden page ignores late feedback');
 console.log(checks);fs.writeFileSync('docs/implementation/ui-review-20261113/native.json',JSON.stringify({checks,requestMode:'settings writes fully mocked; no actual setting modified'},null,2));
}finally{if(mocked)await mp.restoreWxMethod('request');await mp.reLaunch('/pages/home/index');await ready();const d=await state();assert.equal(d.error,'');await mp.disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
