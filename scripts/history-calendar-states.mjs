import automator from 'miniprogram-automator';
import assert from 'node:assert/strict';
const mp=await automator.connect({wsEndpoint:'ws://127.0.0.1:9443'});
try {
 await mp.mockWxMethod('request',{statusCode:200,data:{code:0,data:{items:[],days:[],count:0}}});
 await mp.evaluate(()=>{wx.setStorageSync('token','ui-fixture-only');Object.assign(getApp().globalData,{authenticated:true,profileComplete:true});});
 const p=await mp.navigateTo('/pages/history/index');
 await new Promise(r=>setTimeout(r,500));
 const {windowWidth}=await mp.systemInfo();
 for(const [month,rows] of [['2021-02',4],['2024-02',5],['2026-11',6]]) {
  await mp.evaluate(month=>getCurrentPages().at(-1).setMonth(month),month);
  await new Promise(r=>setTimeout(r,200));
  await p.setData({theme:'light',loading:false,error:'',dayLoading:false,dayError:'',monthError:''});
  const cells=await p.data('cells');assert.equal(Math.ceil(cells.length/7),rows);
  await mp.screenshot({path:`docs/implementation/history-diary-20261114/${windowWidth}-${rows}-rows-empty.png`});
 }
 const cells=await p.data('cells');const day=cells.find(c=>c.date==='2026-11-14');day.count=1234;
 await p.setData({cells,monthError:'月历加载失败，请重试',dayError:'这页日记没能打开，请重试'});
 await mp.screenshot({path:`docs/implementation/history-diary-20261114/${windowWidth}-large-count-error.png`});
 console.log('Native calendar states passed',windowWidth);
} finally {await mp.restoreWxMethod('request');await mp.disconnect();}
