import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
function fixture(){
 let resolve:any;const request=jest.fn(()=>new Promise(r=>resolve=r));const global={offline:false},navigateTo=jest.fn();const module={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../miniapp/utils/fortune.js'),'utf8'),{module,require:()=>({request}),getApp:()=>({globalData:global}),wx:{navigateTo},Date,setTimeout,clearTimeout,encodeURIComponent});
 const p:any={...module.exports,data:{fortune:null,fortuneError:false},_uiVisible:true,setData(patch:any){Object.assign(this.data,patch);}};p.resumeFortune();
 const f={name:'小吉',id:'f1',text:'小事也有小快乐。',date:'2026-11-14',version:'fortune-cute-v1',issuedAt:'2026-11-14T15:59:59.000Z',nextRefreshAt:'2026-11-14T16:00:00.000Z'};
 return {p,f,request,global,navigateTo,resolve:(v:any)=>resolve(v)};
}
beforeEach(()=>{jest.useFakeTimers();jest.setSystemTime(new Date('2026-11-14T15:59:59.000Z'));});
afterEach(()=>jest.useRealTimers());
test('midnight timer refreshes once without changing old text while request is pending',async()=>{
 const {p,f,request,resolve}=fixture();p.acceptFortune(f);await jest.advanceTimersByTimeAsync(1100);expect(request).toHaveBeenCalledTimes(1);expect(p.data.fortune.text).toBe(f.text);expect(p.data.fortuneStale).toBe(true);
 resolve({...f,id:'f2',text:'明天也要轻松点。',date:'2026-11-15',issuedAt:new Date().toISOString(),nextRefreshAt:'2026-11-15T16:00:00.000Z'});await Promise.resolve();await Promise.resolve();expect(p.data.fortune.id).toBe('f2');expect(p.data.fortuneStale).toBe(false);p.stopFortune();expect(jest.getTimerCount()).toBe(0);
});
test('hide invalidates in-flight response, resume schedules expired date, no duplicate request',async()=>{
 const {p,f,resolve,request}=fixture();p.acceptFortune(f);const pending=p.refreshFortune();p.refreshFortune();expect(request).toHaveBeenCalledTimes(1);p.stopFortune();p._uiVisible=false;resolve({...f,id:'wrong'});await pending;expect(p.data.fortune.id).toBe('f1');expect(jest.getTimerCount()).toBe(0);
 jest.advanceTimersByTime(2000);p._uiVisible=true;p.resumeFortune();expect(p.data.fortuneStale).toBe(true);await jest.advanceTimersByTimeAsync(150);expect(request).toHaveBeenCalledTimes(2);p.stopFortune();
});
test('offline cache does not reset clock or spin; errors preserve dated sign and tap retries',async()=>{
 const {p,f,global,request}=fixture();p.acceptFortune(f);jest.advanceTimersByTime(500);global.offline=true;p.acceptFortune(f);expect(p.fortuneOffset).toBe(0);jest.advanceTimersByTime(1000);p.fortuneFailed();expect(p.data.fortune).toEqual(f);expect(p.data.fortuneStale).toBe(true);expect(request).not.toHaveBeenCalled();p.fortuneCard();expect(request).toHaveBeenCalledTimes(1);p.stopFortune();
});
test('normal tap passes server date/version/issue time and old server remains compatible',()=>{
 const {p,f,navigateTo}=fixture();p.acceptFortune(f);p.fortuneCard();const url=navigateTo.mock.calls[0][0].url;expect(url).toContain('fortuneDate=2026-11-14');expect(url).toContain('fortuneVersion=fortune-cute-v1');expect(url).toContain('fortuneAt=');p.acceptFortune({text:'旧版短句'});p.fortuneCard();expect(navigateTo.mock.calls[1][0].url).toBe('/pages/card/index?kind=fortune');p.stopFortune();
});
test('native card route decodes timestamp before posting the displayed fortune reference',async()=>{
 let definition:any;const request=jest.fn(async()=>{throw Error('stop after payload capture');});
 vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../miniapp/pages/card/index.js'),'utf8'),{require:(name:string)=>name.includes('canvas')?{draw:jest.fn()}:{page:(p:any)=>definition=p,request},decodeURIComponent});
 const stamp='2026-11-14T15:59:59.000Z';
 await expect(definition.load.call({query:{kind:'fortune',fortuneDate:'2026-11-14',fortuneVersion:'fortune-cute-v1',fortuneAt:encodeURIComponent(stamp)}})).rejects.toThrow('stop after payload capture');
 expect(request).toHaveBeenCalledWith('/cards','POST',{kind:'fortune',fortuneDate:'2026-11-14',fortuneVersion:'fortune-cute-v1',fortuneAt:stamp});
});
