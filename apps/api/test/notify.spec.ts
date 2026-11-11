jest.mock('../src/config',()=>({config:{WX_MOCK:'false',APP_ENV:'staging'}}));
import {Notify,templates} from '../src/notify';import {Wechat} from '../src/wechat';import {config} from '../src/config';
describe('notification delivery outcomes',()=>{
 const original=config.WX_MOCK;
 afterEach(()=>{config.WX_MOCK=original;delete templates.daily_remind;});
 test('missing template fails without sending',async()=>{config.WX_MOCK='false';const json=jest.fn();expect(await new Notify({json} as unknown as Wechat).send('u','daily_remind','x')).toBe('failed');expect(json).not.toHaveBeenCalled();});
 test.each([[0,'sent'],[43101,'failed'],[45009,'failed']])('provider code %s maps to %s',async(code,status)=>{config.WX_MOCK='false';templates.daily_remind={id:'configured',field:'thing1'};const wx={token:async()=> 'test-token',json:async()=>({errcode:code})};expect(await new Notify(wx as unknown as Wechat).send('u','daily_remind','x')).toBe(status);});
 test('timeout remains uncertain rather than pretending delivery',async()=>{config.WX_MOCK='false';templates.daily_remind={id:'configured',field:'thing1'};const wx={token:async()=> 'test-token',json:async()=>{throw Error('timeout');}};await expect(new Notify(wx as unknown as Wechat).send('u','daily_remind','x')).rejects.toThrow('timeout');});
});
