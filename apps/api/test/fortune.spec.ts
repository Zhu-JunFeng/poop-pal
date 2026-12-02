import {createHash} from 'node:crypto';
import {dailyFortune,fortuneDate,fortuneForCard} from '../src/fortune';
const activate='2026-11-14T00:00:00+08:00', now=new Date('2026-11-14T10:00:00+08:00');
const ref=(f:ReturnType<typeof dailyFortune>)=>({fortuneDate:f.date,fortuneVersion:f.version,fortuneAt:f.issuedAt});
const data=require('@tongtong/shared/src/fortune-v1.json');
test('60 unique versioned short fortunes with source IDs',()=>{
 expect(data.items).toHaveLength(60);expect(new Set(data.items.map((x:any)=>x.id)).size).toBe(60);
 expect(new Set(data.items.map((x:any)=>x.text)).size).toBe(60);
 for(const item of data.items){expect([...item.text].length).toBeLessThanOrEqual(24);expect(item.sourceNo).toBeGreaterThan(0);expect(['大吉','小吉']).toContain(item.name);}
});
test('all users have no repeats in any 30-day window including ring, month and year boundaries',()=>{
 for(let u=0;u<30;u++){const items=Array.from({length:150},(_,d)=>dailyFortune('user-'+u,new Date(+now+d*86400000),activate).id);
  for(let d=0;d<=120;d++)expect(new Set(items.slice(d,d+30)).size).toBe(30);
  expect(new Set(items.slice(0,60)).size).toBe(60);expect(items[60]).toBe(items[0]);}
});
test('same user/date independent of device, clock time and process cache; users get varied permutations',()=>{
 const a=dailyFortune('a',now,activate),b=dailyFortune('a',new Date('2026-11-14T23:59:59+08:00'),activate);
 expect(a.id).toBe(b.id);expect(a.text).toBe(b.text);
 expect(new Set(Array.from({length:30},(_,i)=>dailyFortune('u'+i,now,activate).id)).size).toBeGreaterThan(10);
 jest.resetModules();expect(require('../src/fortune').dailyFortune('a',now,activate)).toEqual(a);
});
test('midnight changes sign, 04:00 does not, exact Shanghai date and refresh deadline',()=>{
 const before=dailyFortune('a',new Date('2026-11-14T23:59:59.999+08:00'),activate);
 const zero=dailyFortune('a',new Date('2026-11-15T00:00:00+08:00'),activate);
 expect(before.id).not.toBe(zero.id);expect(before.nextRefreshAt).toBe('2026-11-14T16:00:00.000Z');
 expect(zero.date).toBe('2026-11-15');expect(zero.id).toBe(dailyFortune('a',new Date('2026-11-15T04:00:00+08:00'),activate).id);
 expect(fortuneDate(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01-01');
});
test('unset activation preserves frozen old formula; fixed future activation does not drift on restart',()=>{
 const legacy=require('@tongtong/shared/src/fortune-legacy-v2.json');
 for(const stamp of ['2026-11-13T23:59:59+08:00','2026-11-14T02:00:00+08:00','2026-11-14T04:00:00+08:00']){
  const d=new Date(stamp),day=new Date(+d+4*3600000).toISOString().slice(0,10);
  const i=parseInt(createHash('sha256').update('a'+day).digest('hex').slice(0,8),16)%(day<'2026-11-14'?12:legacy.length);
  expect(dailyFortune('a',d).text).toBe(legacy[i]);expect(dailyFortune('a',d,'2026-11-16T00:00:00+08:00').text).toBe(legacy[i]);
 }
 expect(dailyFortune('a',new Date('2026-11-13T23:59:59+08:00'),activate).version).toBe('legacy-home-copy-v2');
 expect(dailyFortune('a',new Date(activate),activate).version).toBe(data.version);
});
test('card preserves the displayed previous-day legacy sign across activation, and new sign across midnight',()=>{
 for(const stamp of ['2026-11-13T03:00:00+08:00','2026-11-13T23:59:59+08:00','2026-11-14T23:59:59+08:00']){
  const shown=dailyFortune('a',new Date(stamp),activate),later=new Date(Date.parse(stamp)+86400000);
  expect(fortuneForCard('a',later,activate,ref(shown))).toEqual(shown);
 }
 expect(fortuneForCard('a',now,activate)).toEqual(dailyFortune('a',now,activate));
});
test('card rejects expired, future, mismatched date, unknown version and partial references',()=>{
 const shown=dailyFortune('a',now,activate),r=ref(shown);
 for(const bad of [{...r,fortuneDate:'2026-11-13'},{...r,fortuneVersion:'fake'},{fortuneDate:r.fortuneDate},{...r,fortuneAt:'nonsense'},{...r,fortuneAt:'2026-11-14T23:00:00+08:00'}])expect(()=>fortuneForCard('a',now,activate,bad)).toThrow();
 expect(()=>fortuneForCard('a',new Date(+now+2*86400000),activate,r)).toThrow(/过期/);
});

jest.mock('../src/config',()=>({config:{FORTUNE_V1_ACTIVATE_AT:'2026-11-14T00:00:00+08:00',APP_ENV:'local'}}));
jest.mock('../src/rewards',()=>({appearance:async()=>({})}));
import {Cards} from '../src/cards';
test('actual card service uses the shared selector, rejects injected text and keeps reference metadata',async()=>{
 const service=new Cards({} as any,{} as any,{} as any,{} as any),create=jest.fn(async()=>({})),tx={share:{create}} as any,user={id:'a'} as any;
 const shown=dailyFortune('a',now,activate),card=await service.create(tx,user,{kind:'fortune',...ref(shown)},now);
 expect(card.payload).toMatchObject({text:shown.text,fortuneId:shown.id,fortuneDate:shown.date,title:'今日吉便 · '+shown.name,caption:shown.date+' · 娱乐小签'});
 await expect(service.create(tx,user,{kind:'fortune',text:'client text'},now)).rejects.toThrow();
 await expect(service.create(tx,user,{kind:'record',...ref(shown)},now)).rejects.toThrow();
 expect(create).toHaveBeenCalledTimes(1);
});
