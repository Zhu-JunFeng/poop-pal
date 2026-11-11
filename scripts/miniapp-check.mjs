import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';
const root='apps/miniapp';const app=JSON.parse(fs.readFileSync(root+'/app.json','utf8'));let count=0,bytes=0;
function assert(v,m){if(!v)throw Error(m);}
for(const p of app.pages)for(const ext of ['js','json','wxml','wxss'])assert(fs.existsSync(`${root}/${p}.${ext}`),`${p}.${ext} missing`);
function walk(dir){for(const f of fs.readdirSync(dir)){const p=path.join(dir,f);if(fs.statSync(p).isDirectory()){walk(p);continue;}const s=fs.readFileSync(p,'utf8');bytes+=Buffer.byteLength(s);if(p.endsWith('.js')){new vm.Script(s,{filename:p});count++;}if(p.endsWith('.json'))JSON.parse(s);if(p.endsWith('.wxss')&&!p.endsWith('tokens.wxss'))assert(!/#[a-fA-F0-9]{3,8}\b/.test(s),`Bare color: ${p}`);if(p.endsWith('.wxml'))assert(!s.includes('分享'),`Forbidden copy: ${p}`);}}
walk(root);assert(bytes<1.5*1024*1024,'Package too large');assert(fs.readdirSync(root+'/assets/medals').length===50,'50 medals required');console.log(`Miniapp: ${app.pages.length} pages, ${count} scripts, ${(bytes/1024).toFixed(1)} KiB; checks passed`);
