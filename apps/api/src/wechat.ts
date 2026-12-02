import {metrics} from './monitoring';
import { sealSession,sessionCacheKey } from './payment-adapter';
import { Injectable } from '@nestjs/common';
import { Db } from './db';
import { config } from './config';
import { BizError } from './errors';
@Injectable()
export class Wechat {
    constructor(private db: Db) {}
    private access = '';
    private expires = 0;
    async json(url:string,body?:unknown){const start=Date.now();let failed=true;try{const r=await fetch(url,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:body?{'Content-Type':'application/json'}:undefined,signal:AbortSignal.timeout(8000)});if(!r.ok)throw new BizError(503,5000,'微信服务暂不可用');const text=await r.text(),data=(text?JSON.parse(text):{}) as Record<string,unknown>;failed=data.errcode!==undefined&&data.errcode!==0;return data;}finally{metrics.observe('wechat',Date.now()-start,failed);}}
    async login(code: string) {
        if (config.WX_MOCK === 'true') {
            if (!/^local:[a-zA-Z0-9_-]{1,40}$/.test(code))
                throw new BizError(401, 2001, '本地登录码无效');
            return code;
        }
        const r = await this.json(`https://api.weixin.qq.com/sns/jscode2session?appid=${config.WX_APPID}&secret=${config.WX_SECRET}&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`);
        if (typeof r.openid !== 'string')
            throw new BizError(401, 2001, '登录已过期');
        if(typeof r.session_key==='string')await this.db.redis.set(sessionCacheKey(r.openid),sealSession(r.session_key),'EX',86400);
        return r.openid;
    }
    async token() { if (Date.now() < this.expires)
        return this.access; const r = await this.json(`https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${config.WX_APPID}&secret=${config.WX_SECRET}`); if (typeof r.access_token !== 'string')
        throw new BizError(503, 5000, '微信服务暂不可用'); this.access = r.access_token; this.expires = Date.now() + Math.max(60, Number(r.expires_in) - 300) * 1000; return this.access; }
    async check(text: string, openid: string) {
        if (!text)
            return;
        if (config.WX_MOCK === 'true') {
            if (text.includes('[risk]'))
                throw new BizError(422, 3004, '换个说法');
            return;
        }
        const r = await this.json(`https://api.weixin.qq.com/wxa/msg_sec_check?access_token=${await this.token()}`, { openid, scene: 2, version: 2, content: text });
        const result = r.result as {
            suggest?: string;
        } | undefined;
        if (r.errcode !== 0 || result?.suggest !== 'pass')
            throw new BizError(422, 3004, '换个说法');
    }
    async acode(scene: string) { if (config.WX_MOCK === 'true')
        return { mock: true, image: null, label: '本地测试码不可扫描' }; const version = config.WX_CODE_VERSION || (config.APP_ENV === 'prod' ? 'release' : 'trial'); const cacheKey = `wxcode:v2:${config.WX_APPID}:${config.APP_ENV}:${version}:${scene}`; const cached = await this.db.redis.get(cacheKey); if(cached) return {mock:false,image:cached}; const r = await fetch(`https://api.weixin.qq.com/wxa/getwxacodeunlimit?access_token=${await this.token()}`, { method: 'POST', body: JSON.stringify({ scene, page: 'pages/test/index', check_path: version === 'release', env_version: version }), signal: AbortSignal.timeout(8000) }); if (!r.ok || !r.headers.get('content-type')?.startsWith('image/'))
        throw new BizError(503, 5000, '图片暂时未生成'); const image = Buffer.from(await r.arrayBuffer()).toString('base64'); await this.db.redis.set(cacheKey, image, 'EX', 30 * 86400); return { mock: false, image };  }
}
