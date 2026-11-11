import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Social } from './social';
import { Exports } from './exports';
import { Api } from './api';
import { Db } from './db';
import { Wechat } from './wechat';
import { Teams } from './teams';
import { Records } from './records';
import { Growth } from './growth';
import { Jobs } from './jobs';
import { Notify } from './notify';
import { config } from './config';
@Module({ imports: [ScheduleModule.forRoot()], controllers: [Api], providers: [Social, Exports, Db, Wechat, Teams, Records, Growth, Jobs, Notify] })
export class AppModule {
}
async function main() { const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false }); app.useBodyParser('json', { limit: '32kb' }); app.enableShutdownHooks(); await app.listen(config.PORT, config.LISTEN_HOST); }
if (require.main === module)
    void main();
