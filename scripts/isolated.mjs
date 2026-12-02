// Real database fixtures, always in a new local schema. Never changes public data.
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
if(existsSync('.env'))for(const line of readFileSync('.env','utf8').split('\n')){const m=line.match(/^([A-Z_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2];}
const suite=process.argv[2];if(!['reactions','chat','management','competitions','settlement','hall','couples','notifications','moderation','risk','rewards','predictions','collection','personal_reports','membership','payments','tasks','performance','record_lock','sharing','boss','payment_flow','cards','perf_rules'].includes(suite))throw Error('Choose management, competitions or settlement');
if(process.env.APP_ENV!=='local'||process.env.WX_MOCK!=='true')throw Error('Isolated fixtures require local mock environment');
const db=new URL(process.env.DATABASE_URL),redis=new URL(process.env.REDIS_URL);
if(!['localhost','127.0.0.1','[::1]'].includes(db.hostname)||!['localhost','127.0.0.1','[::1]'].includes(redis.hostname))throw Error('Local database and Redis required');
const prefix=suite==='competitions'?'competition':suite;db.searchParams.set('schema',prefix+'_'+Date.now()+'_'+randomUUID().slice(0,8));redis.pathname='/2';
const env={...process.env,DATABASE_URL:db.toString(),REDIS_URL:redis.toString()};
for(const args of [['db:deploy'],['db:seed'],['--filter','api','test:'+suite]]){const r=spawnSync('pnpm',args,{env,stdio:'inherit'});if(r.status!==0)process.exit(r.status??1);}
