import automator from 'miniprogram-automator';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const root=process.cwd(),output=path.resolve(process.env.TEST_EVIDENCE_DIR||'docs/implementation/full-acceptance/20261112-full-01/native');
const project=process.env.TEST_PROJECT_DIR||'/tmp/tongtong-native-full-01',cli='/Applications/wechatwebdevtools.app/Contents/MacOS/cli';
const env={...process.env,APP_ENV:'local',WX_MOCK:'true',TEST_API_BASE:'http://127.0.0.1:3103/api/v1',DATABASE_URL:'postgresql://acceptance:acceptance_only@127.0.0.1:57433/acceptance?schema=public',REDIS_URL:'redis://127.0.0.1:58333/0',TEST_EVIDENCE_DIR:output};
const require=createRequire(new URL('../apps/api/package.json',import.meta.url));
const {PrismaClient}=require('@prisma/client'),Redis=require('ioredis');
const db=new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}}),redis=new Redis(env.REDIS_URL);
await fs.mkdir(output,{recursive:true});
async function command(file,args,log,options={}){
 const handle=await fs.open(log,'w');
 try{return await new Promise((resolve,reject)=>{const child=spawn(file,args,{env,stdio:['ignore',handle.fd,handle.fd],...options});const timer=file===cli?setTimeout(()=>child.kill('SIGTERM'),90000):null;child.on('error',error=>{if(timer)clearTimeout(timer);reject(error);});child.on('exit',code=>{if(timer)clearTimeout(timer);resolve(code);});});}finally{await handle.close();}
}
const originalWs=process.env.ORIGINAL_WECHAT_WS||'ws://127.0.0.1:9421';
const originalPort=new URL(originalWs).port;
assert(['localhost','127.0.0.1'].includes(new URL(originalWs).hostname)&&originalPort,'Original automation must be a local endpoint');
const mp=await automator.connect({wsEndpoint:originalWs});
// Keep credentials in memory only; never put tokens in acceptance artifacts.
const saved=await mp.evaluate(()=>({storage:wx.getStorageInfoSync().keys.map(key=>[key,wx.getStorageSync(key)]),theme:getApp().globalData.theme,reduceMotion:getApp().globalData.reduceMotion,offline:getApp().globalData.offline}));
await mp.disconnect();
const statuses=[];
try{
 for(let attempt=0;attempt<30;attempt++){
  try{if((await fetch('http://127.0.0.1:3103/health',{signal:AbortSignal.timeout(2000)})).ok)break;}catch{}
  if(attempt===29)throw Error('Acceptance API not ready');
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 assert.equal((await db.$queryRawUnsafe('SELECT current_database() AS name'))[0].name,'acceptance');
 assert.equal(await redis.ping(),'PONG');
 const response=await fetch(env.TEST_API_BASE+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:'local:environment_'+randomUUID().slice(0,8)})});
 assert(response.ok);const account=(await response.json()).data;
 assert(await db.user.findUnique({where:{id:account.user.id}}),'API and database must be the same environment');
 assert((await fetch(env.TEST_API_BASE+'/me',{headers:{Authorization:'Bearer '+account.token}})).ok);
 const minute=Math.floor(Date.now()/60000);
 assert((await Promise.all([minute,minute-1].map(value=>redis.get(`limit:${account.user.id}:r:${value}`)))).some(value=>Number(value)>0),'API and Redis must share the same rate-limit namespace');
 await fs.writeFile(output+'/environment.json',JSON.stringify({at:new Date().toISOString(),api:env.TEST_API_BASE,database:'acceptance',redis:'SSH loopback 58333/0',sameUserVerified:true,sameRedisVerified:true},null,2));
 // Automation can reuse a compiled window even when files changed and hot reload is off.
 if(await fs.stat(project).then(()=>true,()=>false))await command(cli,['close','--project',project],output+'/close-test-project.log');
 await fs.mkdir(project+'/apps',{recursive:true});await fs.cp(root+'/apps/miniapp',project+'/apps/miniapp',{recursive:true});await fs.copyFile(root+'/project.config.json',project+'/project.config.json');
 await fs.writeFile(project+'/apps/miniapp/config.js',`module.exports=${JSON.stringify({apiBase:env.TEST_API_BASE,local:true,localAccount:'full-acceptance'})};\n`);
 assert.equal(await command(cli,['auto','--project',project,'--auto-port',process.env.TEST_WECHAT_PORT||'9422'],output+'/launch.log'),0);
 const port=(await fs.readFile(output+'/launch.log','utf8')).match(/"autoPort":\s*(\d+)/)?.[1];
 assert(port,'Developer tools did not report an automation port');
 env.TEST_WECHAT_WS='ws://127.0.0.1:'+port;
 const suites=process.env.NATIVE_SUITES?.split(',')||['acceptance','phase2','games','reports','rewards','moderation','commerce','membership','errors'];
 for(const suite of suites){
  const startedAt=new Date().toISOString();
  const code=await command(process.execPath,['scripts/wechat-'+suite+'.mjs'],output+'/'+suite+'.log');
  statuses.push({suite,startedAt,endedAt:new Date().toISOString(),exitCode:code});
  await fs.writeFile(output+'/status.json',JSON.stringify(statuses,null,2));
  console.log(suite,code===0?'PASS':'FAIL');
 }
}finally{
 await db.$disconnect();await redis.quit();
 await command(cli,['auto','--project',root,'--auto-port',originalPort],output+'/restore.log');
 const original=await automator.connect({wsEndpoint:originalWs});
 await original.evaluate(saved=>{wx.clearStorageSync();saved.storage.forEach(([key,value])=>wx.setStorageSync(key,value));Object.assign(getApp().globalData,{theme:saved.theme,reduceMotion:saved.reduceMotion,offline:saved.offline,result:null});},saved);
 await original.reLaunch('/pages/home/index');await original.disconnect();
}
if(statuses.some(s=>s.exitCode!==0))process.exitCode=1;
