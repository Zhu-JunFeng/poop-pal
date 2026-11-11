import {randomUUID} from 'node:crypto';
import Redis from 'ioredis';
// Compare ownership on renewal and release: an expired worker cannot delete its successor's lock.
export class Lease {
 private timer?:ReturnType<typeof setInterval>;private lost=false;private renewing=false;
 private constructor(private redis:Redis,private key:string,private token:string,private ttl:number){}
 static async acquire(redis:Redis,key:string,ttl=60000){const token=randomUUID();if(await redis.set(key,token,'PX',ttl,'NX')!=='OK')return null;const lease=new Lease(redis,key,token,ttl);lease.timer=setInterval(()=>void lease.renew(),Math.floor(ttl/3));lease.timer.unref();return lease;}
 async renew(){if(this.renewing||this.lost)return;this.renewing=true;try{const ok=await this.redis.eval("if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('pexpire',KEYS[1],ARGV[2]) else return 0 end",1,this.key,this.token,this.ttl);if(ok!==1)this.lost=true;}catch{this.lost=true;}finally{this.renewing=false;}}
 assert(){if(this.lost)throw Error('LeaseLost');}
 async release(){if(this.timer)clearInterval(this.timer);await this.redis.eval("if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",1,this.key,this.token);}
}
