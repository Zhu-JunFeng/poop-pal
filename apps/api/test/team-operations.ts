import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const base=process.env.TEST_API_BASE||'http://127.0.0.1:3100/api/v1';
const run='teams_'+randomUUID().slice(0,8);let checks=0;
async function call(path:string,method='GET',body?:unknown,token?:string,key:string=randomUUID()){
 const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(method==='GET'?{}:{'Idempotency-Key':key})},...(method==='GET'?{}:{body:JSON.stringify(body||{})})});return {status:response.status,body:await response.json()};
}
async function ok(path:string,method='GET',body?:unknown,token?:string,key?:string){const r=await call(path,method,body,token,key);assert.equal(r.status,200,path+': '+JSON.stringify(r.body));checks++;return r.body.data;}
async function main(){
 const [owner,member]=await Promise.all(['owner','member'].map(n=>ok('/auth/login','POST',{code:'local:'+run+n})));
 const names=await ok('/teams/names','GET',undefined,owner.token);assert.equal(new Set(names.items).size,3);assert(names.items.every((n:string)=>n.length>=2&&n.length<=12));checks++;
 const team=(await ok('/teams','POST',{name:names.items[0],type:'pal'},owner.token)).team;
 await ok('/teams/join','POST',{code:team.code},member.token);
 assert.equal((await call('/teams/'+team.id+'/disband','POST',{confirm:false},owner.token)).status,400);checks++;
 assert.equal((await call('/teams/'+team.id+'/disband','POST',{confirm:true},member.token)).status,403);checks++;
 const key=randomUUID();await Promise.all([1,2].map(()=>ok('/teams/'+team.id+'/disband','POST',{confirm:true},owner.token,key)));
 assert.equal((await ok('/teams/mine','GET',undefined,owner.token)).pal,null);assert.equal((await ok('/teams/mine','GET',undefined,member.token)).pal,null);checks++;
 assert.equal((await call('/teams/preview?code='+team.code,'GET',undefined,member.token)).status,404);checks++;
 assert.equal((await call('/teams/join','POST',{code:team.code},member.token)).status,404);checks++;
 await ok('/teams','POST',{name:'重新集合队',type:'pal'},member.token);
 console.log(JSON.stringify({run,passed:checks,scenarios:['three original team names','explicit confirmation','owner permission','concurrent idempotency','all members detached','revoked invite code','new team after disband']},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
