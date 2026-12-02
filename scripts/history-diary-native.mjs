import automator from 'miniprogram-automator';import fs from 'node:fs/promises';import assert from 'node:assert/strict';
const out='docs/implementation/history-diary-20261114';await fs.mkdir(out,{recursive:true});
const mp=await automator.connect({wsEndpoint:'ws://127.0.0.1:9443'});
try{
 await mp.mockWxMethod('request',{statusCode:200,data:{code:0,data:{user:{id:'fixture',profileComplete:true},items:[],days:[{date:'2026-11-14',count:2},{date:'2026-11-12',count:1}],teams:[],total:0}}});
 await mp.evaluate(()=>{wx.setStorageSync('token','ui-fixture-only');Object.assign(getApp().globalData,{authenticated:true,profileComplete:true});});
 const p=await mp.navigateTo('/pages/history/index');await new Promise(r=>setTimeout(r,700));assert.equal((await mp.currentPage()).path,'pages/history/index');
 const sys=await mp.systemInfo();
 for(const theme of ['light','dark']){
 await p.setData({theme,loading:false,error:'',offline:false,dayLoading:false,dayError:'',monthError:'',selected:'2026-11-14',count:2,backfill:1,items:[{id:'a',shapeName:'完美香蕉',shapeCode:'banana',time:'16:41',counted:true,details:'很顺 · 0 秒 · 家里',note:'忙忙碌碌的一天，也记得给自己留一点轻松。'},{id:'b',shapeName:'神秘生物',shapeCode:'mystery',time:'15:25',isBackfill:true,details:''}]});
 await mp.callWxMethod('pageScrollTo',{scrollTop:0,duration:0});await new Promise(r=>setTimeout(r,300));await mp.screenshot({path:`${out}/${sys.windowWidth}-${theme}-calendar.png`});
 await mp.callWxMethod('pageScrollTo',{scrollTop:420,duration:0});await new Promise(r=>setTimeout(r,300));await mp.screenshot({path:`${out}/${sys.windowWidth}-${theme}-entries.png`});
 }
 console.log('Native diary captured',sys.windowWidth);
}finally{await mp.restoreWxMethod('request');await mp.disconnect();}
