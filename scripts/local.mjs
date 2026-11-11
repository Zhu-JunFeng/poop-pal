import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
if(existsSync('.env'))for(const line of readFileSync('.env','utf8').split('\n')){const m=line.match(/^([A-Z_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2];}
const actions={migrate:['--filter','api','exec','prisma','migrate','deploy'],seed:['--filter','api','seed'],settlement:['--filter','api','test:settlement']};
const args=actions[process.argv[2]];if(!args)throw Error('Choose migrate, seed, settlement');const result=spawnSync('pnpm',args,{stdio:'inherit',env:process.env});process.exit(result.status||0);
