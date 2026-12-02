import automator from 'miniprogram-automator';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
if(process.env.APP_ENV!=='local'||process.env.WX_MOCK!=='true')throw Error('Local fixtures only');
const {PrismaClient}=createRequire(new URL('../apps/api/package.json',import.meta.url))('@prisma/client');
const db=new PrismaClient(),run='multi_'+randomUUID().slice(0,8),checks=[];
const mp=await automator.connect({wsEndpoint:process.env.TEST_WECHAT_WS||'ws://127.0.0.1:9421'});
const saved=await mp.evaluate(()=>wx.getStorageInfoSync().keys.filter(key=>key.startsWith('cache:')||['token','refreshToken','localAccount'].includes(key)).map(key=>[key,wx.getStorageSync(key)]));
async function until(predicate){const deadline=Date.now()+20000;while(Date.now()<deadline){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,150));}throw Error('UI timeout');}
async function api(path,body,token){const response=await fetch((process.env.TEST_API_BASE||'http://127.0.0.1:3100/api/v1')+path,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID(),...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});const result=await response.json();assert.equal(response.status,200,result.message);return result.data;}
async function open(path){const screen=await mp.reLaunch(path);await until(async()=>await screen.data('loading')===false);assert.equal(await screen.data('error'),'');return screen;}
try{
 const account=await api('/auth/login',{code:'local:'+run});
 await db.entitlement.create({data:{userId:account.user.id,productId:'vip_month',sourceKey:'fixture:'+run,expireAt:new Date(Date.now()+86400000)}});
 for(const name of ['第一支测试队','第二支测试队','第三支测试队'])await api('/teams',{name,type:'pal'},account.token);
 await mp.evaluate(account=>{wx.getStorageInfoSync().keys.filter(key=>key.startsWith('cache:')).forEach(key=>wx.removeStorageSync(key));wx.setStorageSync('token',account.token);wx.setStorageSync('refreshToken',account.refreshToken);getApp().globalData.offline=false;},account);
 let screen=await open('/pages/team/index');const teams=await screen.data('teams');assert.equal(teams.length,3);checks.push('active fixture membership displays three teams');
 for(const team of teams){await until(async()=>!await screen.data('busy')&&!await screen.data('loading'));await mp.evaluate(id=>getCurrentPages().slice(-1)[0].switchTeam({currentTarget:{dataset:{id}}}),team.id);await until(async()=>await screen.data('detail.team.id')===team.id&&!await screen.data('busy')&&!await screen.data('loading'));assert.equal(await screen.data('detail.team.name'),team.name);}checks.push('each team switch loads its own detail');
 await db.teamEntitlement.create({data:{teamId:teams[1].id,itemId:'crest-pastel',sourceKey:'fixture:'+run+':crest'}});
 screen=await open('/pages/wardrobe/index');const wardrobeTeams=await screen.data('teams'),targetIndex=wardrobeTeams.findIndex(team=>team.id===teams[1].id);
 await mp.evaluate(value=>getCurrentPages().slice(-1)[0].team({detail:{value}}),targetIndex);
 await until(async()=>(await screen.data('inventory.items')).find(item=>item.id==='crest-pastel').quantity===1);
 await mp.evaluate(()=>getCurrentPages().slice(-1)[0].equip({currentTarget:{dataset:{id:'crest-pastel'}}}));
 await until(async()=>await screen.data('inventory.equipped.crest')==='crest-pastel');checks.push('team-scoped fixture asset equips on selected team');
 await mp.screenshot({path:(process.env.TEST_EVIDENCE_DIR||'docs/implementation/native-ui')+'/membership-team-wardrobe.png'});
 await mp.evaluate(value=>getCurrentPages().slice(-1)[0].team({detail:{value}}),targetIndex===0?1:0);
 await until(async()=>(await screen.data('inventory.items')).find(item=>item.id==='crest-pastel').quantity===0);assert.equal((await screen.data('inventory.equipped')).crest,undefined);checks.push('switching teams does not leak team-owned inventory or appearance');
 await db.entitlement.updateMany({where:{sourceKey:'fixture:'+run},data:{expireAt:new Date(0)}});
 screen=await open('/pages/team/index');assert.equal((await screen.data('teams')).length,3);assert.equal(await screen.data('membership.active'),false);checks.push('membership expiry preserves all existing teams');
 const response=await fetch((process.env.TEST_API_BASE||'http://127.0.0.1:3100/api/v1')+'/teams',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID(),Authorization:'Bearer '+account.token},body:JSON.stringify({name:'超额队伍',type:'pal'})});assert.equal(response.status,409);checks.push('expired membership cannot create an extra team');
 await mp.screenshot({path:(process.env.TEST_EVIDENCE_DIR||'docs/implementation/native-ui')+'/membership-expired-teams.png'});
 await fs.writeFile((process.env.TEST_EVIDENCE_DIR||'docs/implementation/native-ui')+'/membership-checks.json',JSON.stringify({run,checks,fixture:'Membership and team asset explicitly seeded; no real payment'},null,2));
}finally{
 await db.$disconnect();await mp.evaluate(saved=>{wx.getStorageInfoSync().keys.filter(key=>key.startsWith('cache:')||['token','refreshToken','localAccount'].includes(key)).forEach(key=>wx.removeStorageSync(key));saved.forEach(([key,value])=>wx.setStorageSync(key,value));},saved);await mp.reLaunch('/pages/home/index');await mp.disconnect();
}
console.log({run,passed:checks.length,checks});
