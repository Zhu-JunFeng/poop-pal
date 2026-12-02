import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { config } from './config';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {Prisma} from '@prisma/client';
@Injectable()
export class Db extends PrismaClient<Prisma.PrismaClientOptions,'query'> implements OnModuleInit, OnModuleDestroy {
    private diagnostic?:ReturnType<typeof setInterval>;
    private loop?:ReturnType<typeof monitorEventLoopDelay>;
    constructor(){
        super({errorFormat:'minimal',log:process.env.PERFORMANCE_DIAGNOSTICS==='true'?[{emit:'event',level:'query'}]:[]});
        if(process.env.PERFORMANCE_DIAGNOSTICS==='true'){
            let count=0,total=0,max=0;const loop=this.loop=monitorEventLoopDelay({resolution:20});loop.enable();
            this.$on('query',e=>{count++;total+=e.duration;max=Math.max(max,e.duration);});
            this.diagnostic=setInterval(()=>{
                console.log(JSON.stringify({module:'performance',queries:count,queryMs:total,maxQueryMs:max,eventLoopP95Ms:Number((loop.percentile(95)/1e6).toFixed(2)),eventLoopMaxMs:Number((loop.max/1e6).toFixed(2))}));
                count=0;total=0;max=0;loop.reset();
            },5000);this.diagnostic.unref();
        }
    }
    redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1 });
    async onModuleInit() { await this.$connect(); await this.redis.ping(); }
    async onModuleDestroy() { if(this.diagnostic)clearInterval(this.diagnostic);this.loop?.disable();await this.$disconnect(); await this.redis.quit(); }
    async now() { const offset = config.APP_ENV === 'local' ? Number(await this.redis.get('dev:clock') || 0) : 0; return new Date(Date.now() + offset); }
}
