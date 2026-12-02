import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
const base='output/miniapp-direct-release',out='output/miniapp-payment-sandbox';
assert.equal(JSON.parse(fs.readFileSync(base+'/release.json')).version,'1.0.6');
fs.rmSync(out,{recursive:true,force:true});fs.cpSync(base,out,{recursive:true});
for(const file of ['utils/payment.js','pages/shop/index.js','pages/shop/index.wxml','pages/me/index.wxml'])fs.copyFileSync('apps/miniapp/'+file,out+'/miniapp/'+file);
const config={apiBase:'https://tongtong.zcn.world/api/v1',paymentBase:'https://tongtong.zcn.world/payment-sandbox/api/v1',local:false,paymentSandbox:true};
fs.writeFileSync(out+'/miniapp/config.js','module.exports='+JSON.stringify(config)+';\n');
const requestFile=out+'/miniapp/utils/request.js';let request=fs.readFileSync(requestFile,'utf8');assert(request.includes('url:config.apiBase+path'));request=request.replace('url:config.apiBase+path',"url:(path.startsWith('/payments/')?config.paymentBase:config.apiBase)+path");fs.writeFileSync(requestFile,request);
const shopFile=out+'/miniapp/pages/shop/index.js';let shop=fs.readFileSync(shopFile,'utf8');
shop=shop.replace('paymentSandbox:false','paymentSandbox:true');
shop=shop.replace('items:catalog.items.map','items:catalog.items.filter(product=>product.id===\'card_first\').map');
shop=shop.replace('async pay(order){',`async pay(order){
  let signed;try{signed=JSON.parse(order.parameters.signData);}catch{throw {message:'支付参数无效，请重试'};}
  if(signed.env!==1||signed.productId!=='card_first'||signed.goodsPrice!==100)throw {message:'沙箱支付参数不匹配，已阻止支付'};
`);
fs.writeFileSync(shopFile,shop);
const template=out+'/miniapp/pages/shop/index.wxml';let wxml=fs.readFileSync(template,'utf8');wxml=wxml.replace('<view class="hero">','<view class="paper section">沙箱支付测试 · 仅测试小庆祝卡面。测试权益写入当前账号。</view><view class="hero">');fs.writeFileSync(template,wxml);
const projectFile=out+'/project.config.json',project=JSON.parse(fs.readFileSync(projectFile));assert.equal(project.appid,'wx1a2269f86744bbdf');project.setting.urlCheck=true;fs.writeFileSync(projectFile,JSON.stringify(project,null,2));
const root=path.resolve(out+'/miniapp');const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);const files=walk(root);
const templates=files.filter(f=>f.endsWith('.wxml')).map(f=>path.relative(root,f));const compiled=spawnSync('/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec/wcc',['-o',path.resolve(out+'/templates.js'),...templates],{cwd:root,encoding:'utf8'});assert.equal(compiled.status,0,compiled.stderr);
const manifest={version:'1.0.9',appid:project.appid,base:'1.0.6',...config,templates:templates.length,builtAt:new Date().toISOString(),status:'prepared',files:files.map(f=>({path:path.relative(root,f),sha256:crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')}))};
fs.writeFileSync(out+'/release.json',JSON.stringify(manifest,null,2));console.log(JSON.stringify({version:manifest.version,templates:templates.length,files:files.length,config}));
