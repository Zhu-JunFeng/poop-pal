import {spawnSync} from 'node:child_process';
const url=new URL(process.env.DATABASE_URL);if(!['127.0.0.1','localhost'].includes(url.hostname))throw Error('Local database only');
url.searchParams.set('schema','direct_chat_'+Date.now());
const env={...process.env,DATABASE_URL:url.toString()};
for(const args of [['--filter','api','exec','prisma','migrate','deploy'],['--filter','api','exec','tsx','test/direct-chat.ts']]){const r=spawnSync('pnpm',args,{env,stdio:'inherit'});if(r.status)process.exit(r.status);}
