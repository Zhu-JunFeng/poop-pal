import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../apps/api/package.json',import.meta.url));
const {PrismaClient}=require('@prisma/client'),Redis=require('ioredis');
const db=new PrismaClient(),redis=new Redis(process.env.REDIS_URL);
try{
 const postgres=(await db.$queryRawUnsafe('SHOW server_version'))[0].server_version;
 const redisVersion=(await redis.info('server')).match(/redis_version:([^\r]+)/)?.[1];
 const evidence={checkedAt:new Date().toISOString(),node:process.version,postgres,redis:redisVersion,platform:process.platform,architecture:process.arch};
 assert.equal(process.versions.node.split('.')[0],'22');assert.equal(postgres.split('.')[0],'16');assert.equal(redisVersion?.split('.')[0],'7');
 await writeFile('/evidence/runtime.json',JSON.stringify(evidence,null,2));console.log(evidence);
}finally{await db.$disconnect();await redis.quit();}
