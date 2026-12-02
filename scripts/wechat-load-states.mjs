import automator from 'miniprogram-automator';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const output=process.env.TEST_EVIDENCE_DIR,mp=await automator.connect({wsEndpoint:process.env.TEST_WECHAT_WS});
const pages=JSON.parse(await fs.readFile('apps/miniapp/app.json','utf8')).pages,rows=[];let currentRoute='';
async function until(fn){for(let n=0;n<150;n++){if(await fn())return;await new Promise(r=>setTimeout(r,100));}throw Error('State render timeout: '+currentRoute);}
try{
 for(const theme of ['light','dark']){
  await mp.evaluate(theme=>{wx.clearStorageSync();Object.assign(getApp().globalData,{theme,offline:true,result:null});},theme);
  for(const route of pages){
   currentRoute=theme+' '+route;
   const p=await mp.reLaunch('/'+route);await until(async()=>!await p.data('loading'));
   if(['result','test'].includes(route.split('/')[1])){rows.push({route,theme,status:'N/A: local result/guest quiz, no initial API load'});continue;}
   await until(async()=>!!await p.$('#page-status'));
   const status=await p.$('#page-status');
   if(route.includes('team-join')){await until(async()=>!!await status.$('.offline'));rows.push({route,theme,status:'offline banner; form requests handled by explicit actions'});continue;}
   await mp.evaluate(()=>getCurrentPages().slice(-1)[0].setData({loading:true,error:'',offline:false}));
   await until(async()=>!!await status.$('.skeleton'));
   await mp.evaluate(()=>getCurrentPages().slice(-1)[0].setData({loading:false,error:'验收注入：加载失败',offline:true}));
   await until(async()=>!!await status.$('.error')&&!!await status.$('.offline'));
   if(route.includes('team-create'))await mp.screenshot({path:output+'/team-create-states-'+theme+'.png'});
   rows.push({route,theme,status:'rendered loading/error/offline using explicit state fixtures'});
   await fs.writeFile(output+'/load-states-progress.json',JSON.stringify({rows},null,2));
  }
 }
 await fs.writeFile(output+'/load-states.json',JSON.stringify({rows,scope:'UI projection fixture only; real HTTP/offline behavior separately tested in matrix and errors suites'},null,2));
}finally{await mp.disconnect();}
console.log({passed:rows.length});
