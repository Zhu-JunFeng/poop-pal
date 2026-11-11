jest.mock('../src/config',()=>({config:{WX_MOCK:'false',WX_APPID:'unit-app',WX_SECRET:'test-only',APP_ENV:'staging'}}));
import { Wechat } from '../src/wechat';
import { Db } from '../src/db';
afterEach(()=>jest.restoreAllMocks());
test('code cache reuses images for thirty days and isolates environment/app/scene', async()=>{
 const values=new Map<string,string>();const redis={get:jest.fn(async(key:string)=>values.get(key)||null),set:jest.fn(async(key:string,value:string,..._args:unknown[])=>{values.set(key,value);return 'OK';})};
 const wx=new Wechat({redis} as unknown as Db);
 const fetcher=jest.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({access_token:'test-only',expires_in:7200}),{headers:{'content-type':'application/json'}})).mockResolvedValue(new Response('test-image',{headers:{'content-type':'image/png'}}));
 const first=await wx.acode('abc');expect(first.mock).toBe(false);expect(await wx.acode('abc')).toEqual(first);expect(fetcher).toHaveBeenCalledTimes(2);
 expect(redis.set).toHaveBeenCalledWith('wxcode:v1:unit-app:staging:abc',first.image,'EX',2592000);
 values.clear();fetcher.mockResolvedValueOnce(new Response('rebuilt-image',{headers:{'content-type':'image/png'}}));expect((await wx.acode('abc')).image).not.toBe(first.image);expect(fetcher).toHaveBeenCalledTimes(3);
});
test('provider error is not stored as a successful code image', async()=>{
 const redis={get:jest.fn(async()=>null),set:jest.fn()};const wx=new Wechat({redis} as unknown as Db);
 jest.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({access_token:'test-only',expires_in:7200}))).mockResolvedValueOnce(new Response(JSON.stringify({errcode:400}),{headers:{'content-type':'application/json'}}));
 await expect(wx.acode('abc')).rejects.toThrow('图片暂时未生成');expect(redis.set).not.toHaveBeenCalled();
});
