jest.mock('../src/config',()=>({config:{WX_MOCK:'false',WX_APPID:'unit-app',WX_SECRET:'test-only',APP_ENV:'staging'}}));
import { Wechat } from '../src/wechat';
import { Db } from '../src/db';
afterEach(()=>jest.restoreAllMocks());
test('code timeout can retry the same scene without caching a false success',async()=>{
 const values=new Map<string,string>();
 const redis={get:jest.fn(async(key:string)=>values.get(key)||null),set:jest.fn(async(key:string,value:string)=>{values.set(key,value);return 'OK';})};
 const wechat=new Wechat({redis} as unknown as Db);
 const fetcher=jest.spyOn(globalThis,'fetch')
  .mockResolvedValueOnce(new Response(JSON.stringify({access_token:'test-only',expires_in:7200})))
  .mockRejectedValueOnce(new DOMException('Timed out','TimeoutError'))
  .mockResolvedValueOnce(new Response('retry-image',{headers:{'content-type':'image/png'}}));
 await expect(wechat.acode('same-scene')).rejects.toThrow('Timed out');
 expect(redis.set).not.toHaveBeenCalled();
 expect((await wechat.acode('same-scene')).image).toBe(Buffer.from('retry-image').toString('base64'));
 expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).scene).toBe('same-scene');
 expect(JSON.parse(String(fetcher.mock.calls[2][1]?.body)).scene).toBe('same-scene');
 expect(redis.set).toHaveBeenCalledTimes(1);
});
test('code cache reuses images for thirty days and isolates environment/app/scene', async()=>{
 const values=new Map<string,string>();const redis={get:jest.fn(async(key:string)=>values.get(key)||null),set:jest.fn(async(key:string,value:string,..._args:unknown[])=>{values.set(key,value);return 'OK';})};
 const wx=new Wechat({redis} as unknown as Db);
 const fetcher=jest.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({access_token:'test-only',expires_in:7200}),{headers:{'content-type':'application/json'}})).mockResolvedValue(new Response('test-image',{headers:{'content-type':'image/png'}}));
 const first=await wx.acode('abc');expect(first.mock).toBe(false);expect(await wx.acode('abc')).toEqual(first);expect(fetcher).toHaveBeenCalledTimes(2);
 expect(redis.set).toHaveBeenCalledWith('wxcode:v2:unit-app:staging:trial:abc',first.image,'EX',2592000);
 values.clear();fetcher.mockResolvedValueOnce(new Response('rebuilt-image',{headers:{'content-type':'image/png'}}));expect((await wx.acode('abc')).image).not.toBe(first.image);expect(fetcher).toHaveBeenCalledTimes(3);
});
test('provider error is not stored as a successful code image', async()=>{
 const redis={get:jest.fn(async()=>null),set:jest.fn()};const wx=new Wechat({redis} as unknown as Db);
 jest.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({access_token:'test-only',expires_in:7200}))).mockResolvedValueOnce(new Response(JSON.stringify({errcode:400}),{headers:{'content-type':'application/json'}}));
 await expect(wx.acode('abc')).rejects.toThrow('图片暂时未生成');expect(redis.set).not.toHaveBeenCalled();
});
test('production trial codes skip published-page checks and cannot reuse release images', async()=>{
 const {config}=jest.requireMock('../src/config');
 const previous={...config};config.APP_ENV='prod';config.WX_CODE_VERSION='trial';
 try {
  const values=new Map<string,string>();
  const redis={get:jest.fn(async(k:string)=>values.get(k)||null),set:jest.fn(async(k:string,v:string)=>{values.set(k,v);return 'OK';})};
  const wx=new Wechat({redis} as unknown as Db);
  const fetcher=jest.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({access_token:'test-only',expires_in:7200}))).mockImplementation(async()=>new Response('image',{headers:{'content-type':'image/jpeg'}}));
  await wx.acode('same');
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toMatchObject({env_version:'trial',check_path:false});
  config.WX_CODE_VERSION='release';await wx.acode('same');
  expect(JSON.parse(String(fetcher.mock.calls[2][1]?.body))).toMatchObject({env_version:'release',check_path:true});
  expect(redis.get.mock.calls.map(c=>c[0])).toEqual(['wxcode:v2:unit-app:prod:trial:same','wxcode:v2:unit-app:prod:release:same']);
 } finally { delete config.WX_CODE_VERSION;Object.assign(config,previous); }
});
