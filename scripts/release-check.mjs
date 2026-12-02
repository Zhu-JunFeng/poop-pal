import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

export function checkRelease(env,project,miniapp){
 const checks=[];
 const add=(id,passed,requirement)=>checks.push({id,status:passed?'pass':'blocked',requirement});
 const validUrl=(value,protocols)=>{try{const url=new URL(value);return protocols.includes(url.protocol)&&!!url.hostname;}catch{return false;}};
 add('production-mode',env.APP_ENV==='prod','服务端 APP_ENV=prod');
 add('real-wechat',env.WX_MOCK==='false','生产禁用微信模拟适配');
 add('app-id',/^wx[a-f0-9]{16}$/.test(env.WX_APPID||'')&&env.WX_APPID===project.appid,'服务端与小程序 AppID 一致');
 add('wechat-secret',!!env.WX_SECRET&&!/placeholder|replace|example/i.test(env.WX_SECRET),'仅服务端配置新微信密钥');
 add('jwt-secret',(env.JWT_SECRET||'').length>=32&&!/local.only|test.only|ci.only|acceptance.only|replace|placeholder/i.test(env.JWT_SECRET),'配置独立生产 JWT 密钥');
 add('database-url',validUrl(env.DATABASE_URL,['postgres:','postgresql:']),'配置独立 PostgreSQL 连接');
 add('redis-url',validUrl(env.REDIS_URL,['redis:','rediss:']),'配置独立 Redis 连接');
 add('miniapp-adapter',miniapp.local===false,'小程序使用真实登录适配');
 let apiUrl;try{apiUrl=new URL(miniapp.apiBase);}catch{}
 add('miniapp-https',!!apiUrl&&apiUrl.protocol==='https:'&&!/^(localhost|127\.|0\.|\[?::1\]?$)/i.test(apiUrl.hostname)&&apiUrl.pathname.replace(/\/$/,'')==='/api/v1','小程序 API 使用已配置的 HTTPS 域名及 /api/v1');
 add('domain-check',project.setting?.urlCheck===true,'发布配置开启合法域名校验');
 if(env.PAYMENT_ENABLED==='true'){
  add('payment-contract',env.PAYMENT_CONTRACT_VERIFIED==='true','启用支付前完成官方契约核验');
  add('payment-environment',env.WX_PAY_ENV==='0','生产支付使用正式环境');
  add('payment-credentials',['WX_PAY_OFFER_ID','WX_PAY_APP_KEY','WX_PAY_PUSH_TOKEN','WX_PAY_ENCODING_AES_KEY'].every(key=>!!env[key]),'支付参数仅配置在服务端');
 }
 let templates;try{templates=JSON.parse(env.WX_NOTIFY_TEMPLATES||'{}');}catch{}
 add('subscription-format',!!templates&&typeof templates==='object'&&!Array.isArray(templates)&&Object.values(templates).every(template=>template&&typeof template.id==='string'&&!!template.id&&typeof template.field==='string'&&!!template.field),'订阅模板配置必须为有效 ID/字段映射');
 const manual=['微信认证、备案、类目及合法域名后台核验','真实登录、审核、小程序码及订阅送达','iOS/Android 真机与相册授权验收','生产备份恢复、告警、压测及回退演练','隐私政策、客服主体资料及最终发布授权'];
 if(env.PAYMENT_ENABLED==='true')manual.push('真实付款、退款、到账与对账验收及独立授权');
 return {checkedAt:new Date().toISOString(),staticPassed:checks.every(check=>check.status==='pass'),releaseReady:false,checks,manual:manual.map(requirement=>({status:'pending',requirement})),scope:'Static configuration inspection only; values and credentials omitted; no deployment or external calls'};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const options=process.argv.slice(2),allowed=new Set(['--env-file','--project','--miniapp','--output']);
  for(let index=0;index<options.length;index+=2)if(!allowed.has(options[index])||!options[index+1])throw Error('arguments');
  const argument=(name,fallback)=>{const index=options.indexOf(name);return index<0?fallback:options[index+1];};
  const env={};for(const line of (await fs.readFile(argument('--env-file','.env'),'utf8')).split('\n')){const match=line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);if(match)env[match[1]]=match[2].replace(/^(['"])(.*)\1$/,'$2');}
  const project=JSON.parse(await fs.readFile(argument('--project','project.config.json'),'utf8'));
  const context={module:{exports:{}}};vm.runInNewContext(await fs.readFile(argument('--miniapp','apps/miniapp/config.js'),'utf8'),context,{timeout:100});
  const report=checkRelease(env,project,context.module.exports);const output=argument('--output',null);
  if(output)await fs.writeFile(output,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.staticPassed)process.exitCode=1;
 }catch{console.error('Release check failed: validate input paths, file formats and command arguments. No input values were logged.');process.exitCode=1;}
}
