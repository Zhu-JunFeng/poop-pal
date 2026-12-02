import automator from 'miniprogram-automator';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const out='docs/implementation/record-variants-20261114';await fs.mkdir(out,{recursive:true});
const mp=await automator.connect({wsEndpoint:process.env.TEST_WECHAT_WS||'ws://127.0.0.1:9443'});
try{
 const p=await mp.reLaunch('/pages/home/index');await new Promise(r=>setTimeout(r,1600));
 console.log('page',(await mp.currentPage()).path);
 await p.setData({sheet:true,loading:false,error:''});await mp.evaluate(()=>{const pages=getCurrentPages();pages[pages.length-1].getTabBar().setData({hidden:true});});
 await new Promise(r=>setTimeout(r,500)); const sheet=await p.$('#record-sheet');assert(sheet,'record sheet mounted');
 const sys=await mp.systemInfo();
 for(const theme of ['light','dark']){
 await p.setData({theme});await sheet.setData({theme,visible:true});
 await new Promise(r=>setTimeout(r,250));await mp.screenshot({path:`${out}/${sys.windowWidth}-${theme}-base.png`});
 if(!(await sheet.data('expanded')))await (await sheet.$('.shape-toggle')).tap();
 await new Promise(r=>setTimeout(r,350));assert.equal((await sheet.data('shapes')).length,14);
 await (await sheet.$('.choice[data-id="little-knot"]')).tap();
 await new Promise(r=>setTimeout(r,200));
 const save=await sheet.$('.sheet-save');const box={...await save.offset(),...await save.size()};assert(box.top+box.height<=sys.windowHeight+1,JSON.stringify({box,sys}));
 await mp.screenshot({path:`${out}/${sys.windowWidth}-${theme}-expanded.png`});
 await sheet.setData({details:true,keyboardHeight:260,note:'一条稍长的输入，断网时也要保留。',error:'网络异常，请稍后重试'});
 await new Promise(r=>setTimeout(r,200));await mp.screenshot({path:`${out}/${sys.windowWidth}-${theme}-keyboard.png`});
 await sheet.setData({details:false,keyboardHeight:0,error:'',shapeVariant:null,selection:'1',expanded:false,shapes:(await sheet.data('shapes')).slice(0,7)});
 }
 await fs.writeFile(`${out}/native-${sys.windowWidth}.json`,JSON.stringify({width:sys.windowWidth,native:true,expanded:14,saveReachable:true,keyboard:'simulated height; physical keyboard pending'},null,2));
}finally{await mp.disconnect();}
