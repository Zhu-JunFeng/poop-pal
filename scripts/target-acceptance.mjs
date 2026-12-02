import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const directory='docs/implementation/target-runtime',run=randomUUID(),startedAt=new Date().toISOString();
await mkdir(directory,{recursive:true});
const report={run,startedAt,status:'running',scope:'Isolated target runtime; no host database volumes or published ports'};
await writeFile(directory+'/attempt.json',JSON.stringify(report,null,2));
let exitCode=1;
const compose=['compose','-p','tongtong-acceptance','-f','docker-compose.acceptance.yml'];
const docker=(args)=>new Promise(resolve=>{const child=spawn('docker',[...compose,...args],{stdio:'inherit'});child.once('error',()=>resolve(1));child.once('exit',code=>resolve(code??1));});
try{
 // Only this dedicated test project's disposable data is removed. Never reuse
 // a previous run's database when proving migrations and seed from scratch.
 if(await docker(['down','--volumes','--remove-orphans'])!==0)throw Error('Acceptance cleanup failed');
 exitCode=await docker(['up','--build','--abort-on-container-exit','--exit-code-from','checks']);
 if(exitCode===0){const result=JSON.parse(await readFile(directory+'/result.json','utf8'));if(result.passed!==true||Date.parse(result.completedAt)<Date.parse(startedAt))exitCode=1;}
}catch{exitCode=1;}
await writeFile(directory+'/attempt.json',JSON.stringify({...report,status:exitCode===0?'passed':'failed',completedAt:new Date().toISOString(),exitCode},null,2));
process.exitCode=exitCode;
