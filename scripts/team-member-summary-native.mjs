import automator from 'miniprogram-automator';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {memberSummary}=createRequire(import.meta.url)('../apps/miniapp/utils/member-summary');
const out='docs/implementation/team-member-summary-20261114';
await fs.mkdir(out,{recursive:true});
const mp=await automator.connect({wsEndpoint:'ws://127.0.0.1:9443'});
try{
 await mp.mockWxMethod('request',{statusCode:200,data:{code:0,data:{user:{id:'fixture',profileComplete:true},items:[],teams:[],total:0}}});
 await mp.evaluate(()=>{wx.setStorageSync('token','ui-fixture-only');Object.assign(getApp().globalData,{authenticated:true,profileComplete:true});});
 const p=await mp.reLaunch('/pages/team/index');await new Promise(r=>setTimeout(r,700));
 assert.equal((await mp.currentPage()).path,'pages/team/index');
 const now=Date.now(), members=[
 {userId:'fixture',nickname:'你本人',role:'owner',todayCount:4,latestRecordAt:new Date(now).toISOString()},
 {userId:'b',nickname:'这是一位昵称比较长的队友',role:'member',todayCount:2,latestRecordAt:new Date(now-60000).toISOString()},
 {userId:'c',nickname:'今天慢慢来',role:'member',todayCount:0},
 {userId:'d',nickname:'隐私队友',role:'member',todayRecorded:null,todayCount:null}
 ].map(m=>({...m,...memberSummary(m,now)}));
 const sys=await mp.systemInfo(), boxes=[];
 for(const theme of ['light','dark']){
 await p.setData({theme,loading:false,error:'',offline:false,busy:false,isOwner:false,currentUserId:'fixture',directReady:true,directUnread:{b:120,c:2},detail:{team:{id:'example',name:'示例小队',type:'pal',tier:{name:'纸糊'}},members,applications:[],boss:{}},teams:[{id:'example'}]});
 await mp.callWxMethod('pageScrollTo',{scrollTop:300,duration:0});
 await new Promise(r=>setTimeout(r,300));
 for(const el of await p.$$('.member-chat')){const b={...await el.size(),...await el.offset()};assert.equal(b.width,44);assert.equal(b.height,44);boxes.push(b);}
 await mp.screenshot({path:`${out}/${sys.windowWidth}-${theme}-team.png`});
 }
 await fs.writeFile(out+'/native.json',JSON.stringify({width:sys.windowWidth,boxes,fixture:true},null,2));
 console.log('PASS native',sys.windowWidth);
}finally{await mp.restoreWxMethod('request');await mp.disconnect();}
