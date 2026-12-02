import automator from 'miniprogram-automator';import fs from 'node:fs/promises';import assert from 'node:assert/strict';
const out='docs/implementation/home-fortune-layout-20261113';await fs.mkdir(out,{recursive:true});
const mp=await automator.connect({wsEndpoint:'ws://127.0.0.1:9442'});
try{await mp.reLaunch('/pages/home/index');await new Promise(r=>setTimeout(r,1600));const p=await mp.currentPage();const original=await p.data();const sys=await mp.systemInfo();
for(const theme of ['light','dark']){await p.setData({theme,loading:false,error:'',fortune:{text:'小事做完，也算一种圆满。'}});await new Promise(r=>setTimeout(r,200));const el=await p.$('.fortune'),hero=await p.$('.home-stage'),title=await p.$('.stage-copy');const f={...await el.offset(),...await el.size()},h={...await hero.offset(),...await hero.size()},t={...await title.offset(),...await title.size()};assert(f.top>=h.top && f.left>=t.left+t.width-1,'Fortune must be inside hero, right of title');await mp.screenshot({path:`${out}/${sys.windowWidth}-${theme}.png`});}
await p.setData({theme:original.theme,fortune:original.fortune});console.log('PASS native fortune inside hero, width',sys.windowWidth);
}finally{await mp.disconnect();}
