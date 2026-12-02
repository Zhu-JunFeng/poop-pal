import { createHash } from 'node:crypto';
import { ensure } from './errors';

type Entry = { id:string; name:string; text:string; sourceNo:number };
const catalog = require('@tongtong/shared/src/fortune-v1.json') as {version:string;items:Entry[]};
// Frozen legacy copy: subsequent home copy edits must not change already issued signs.
const legacy = require('@tongtong/shared/src/fortune-legacy-v2.json') as string[];
const DAY = 86400000, SHANGHAI = 8*3600000;
export const fortuneDate = (now:Date) => new Date(+now+SHANGHAI).toISOString().slice(0,10);
const start = (date:string) => Date.parse(date+'T00:00:00+08:00');
const hash = (value:string) => createHash('sha256').update(value).digest('hex');
export type FortuneReference = {fortuneDate?:string;fortuneVersion?:string;fortuneAt?:string};

/** Immutable user-specific permutation, advanced by calendar days (not visits).
 * Repeating the same 60-entry ring also prevents repeats across cycle boundaries.
 * Pure computation avoids database writes, random draws, and unbounded user caches.
 */
export function dailyFortune(userId:string, now:Date, activation?:string) {
 const date=fortuneDate(now), active=!!activation && +now>=Date.parse(activation);
 let index:number, entry:Entry, version:string;
 if(active){
  const order=catalog.items.map((item,index)=>({item,index,key:hash(catalog.version+':'+userId+':'+item.id)}))
   .sort((a,b)=>a.key.localeCompare(b.key)||a.index-b.index);
  const day=Math.floor(start(date)/DAY);
  const selected=order[((day%order.length)+order.length)%order.length];
  index=selected.index;entry=selected.item;version=catalog.version;
 }else{
  const day=new Date(+now+SHANGHAI-4*3600000).toISOString().slice(0,10);
  index=parseInt(hash(userId+day).slice(0,8),16)%(day<'2026-11-14'?12:legacy.length);
  entry={id:'legacy-'+index,name:'签',text:legacy[index],sourceNo:0};version='legacy-home-copy-v2';
 }
 let next=start(date)+DAY;
 // Until activation preserve the existing 04:00 selection boundary as well.
 if(!active){const cutoff=start(date)+4*3600000;next=Math.min(next,+now<cutoff?cutoff:cutoff+DAY);if(activation)next=Math.min(next,Date.parse(activation));}
 return {index,text:entry.text,canDraw:false,name:entry.name,id:entry.id,version,date,
  issuedAt:now.toISOString(),nextRefreshAt:new Date(next).toISOString()};
}

/** Recompute a displayed sign on the server; never accept client-authored text.
 * issuedAt disambiguates the legacy 04:00 transition within one calendar date.
 */
export function fortuneForCard(userId:string, now:Date, activation:string|undefined, ref:FortuneReference={}) {
 const supplied=[ref.fortuneDate,ref.fortuneVersion,ref.fortuneAt];
 if(supplied.every(v=>v===undefined))return dailyFortune(userId,now,activation);
 ensure(supplied.every(v=>typeof v==='string' && v.length>0),'吉签信息不完整，请返回首页刷新');
 const at=new Date(ref.fortuneAt!);
 ensure(Number.isFinite(+at) && +at<=+now,'吉签时间无效');
 const date=fortuneDate(at), today=fortuneDate(now), yesterday=fortuneDate(new Date(+now-DAY));
 ensure(date===ref.fortuneDate && (date===today||date===yesterday),'这支签已过期，请返回首页领取今日签');
 const result=dailyFortune(userId,at,activation);
 ensure(result.version===ref.fortuneVersion,'吉签版本无效，请返回首页刷新');
 return result;
}
