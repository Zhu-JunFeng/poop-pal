import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { config } from './config';
@Injectable()
export class Db extends PrismaClient implements OnModuleInit, OnModuleDestroy {
    redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1 });
    async onModuleInit() { await this.$connect(); await this.redis.ping(); }
    async onModuleDestroy() { await this.$disconnect(); await this.redis.quit(); }
    async now() { const offset = config.APP_ENV === 'local' ? Number(await this.redis.get('dev:clock') || 0) : 0; return new Date(Date.now() + offset); }
}
