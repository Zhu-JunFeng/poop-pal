import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {character}=require('../apps/miniapp/utils/mascot.js');
const root=new URL('../apps/miniapp/assets/characters/',import.meta.url);
fs.mkdirSync(root,{recursive:true});
for(const hat of ['', 'hat-beret','hat-flower'])for(const skin of ['', 'skin-pink', 'skin-cream','skin-cocoa','skin-matcha','skin-lavender','skin-peach'])for(const pose of ['hello','smug','cheer','sleep','buddy','wonder','cool','heart']){
 const body=character(pose,skin,hat).map(s=>{
  const common=`fill="${s.fill||'none'}"${s.stroke?` stroke="${s.stroke}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round"`:''}${s.opacity!==undefined?` opacity="${s.opacity}"`:''}`;
  return s.kind==='ellipse'?`<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx}" ry="${s.ry}" ${common}/>`:`<path d="${s.d.map(([op,...v])=>op+v.join(' ')).join(' ')}" ${common}/>`;
 }).join('');
 fs.writeFileSync(new URL((hat?hat+'-':'')+(skin?skin+'-':'')+pose+'.svg',root),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 280">${body}</svg>\n`);
}

for(const [i,pose] of ['cheer','cool','heart'].entries())fs.copyFileSync(new URL(pose+'.svg',root),new URL('../stickers/'+(i+9)+'.svg',root));

for(const [i,pose] of ['hello','cheer','smug','sleep','buddy','wonder','cool','heart'].entries())fs.copyFileSync(new URL('hat-'+(i%2?'flower':'beret')+'-skin-'+(i%2?'cream':'pink')+'-'+pose+'.svg',root),new URL('../stickers/'+(i+12)+'.svg',root));
