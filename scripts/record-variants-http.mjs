import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
const base='http://127.0.0.1:3105/api/v1';let token;
async function api(path,body,key=randomUUID()){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),'Idempotency-Key':key},body:body?JSON.stringify(body):undefined});const data=await r.json();assert.equal(data.code,0,JSON.stringify(data));return data.data;}
token=(await api('/auth/login',{code:'local:variant_'+randomUUID().slice(0,8)})).token;
const key=randomUUID(),body={shape:7,shapeVariant:'little-knot',durationS:0};const a=await api('/records',body,key),b=await api('/records',body,key);assert.equal(a.record.id,b.record.id);assert.equal(a.record.shapeVariant,'little-knot');assert.equal(a.record.durationS,0);
const old=await api('/records',{shape:1});assert.equal(old.record.shapeVariant,null);assert.equal(old.record.feeling,null);
const history=await api('/records');assert(history.items.some(r=>r.id===a.record.id&&r.shapeVariant==='little-knot'));
const card=await api('/cards',{kind:'record',id:a.record.id});assert.equal(card.payload.shapeVariant,'little-knot');assert.equal(card.payload.shape,7);
const back=await api('/records/backfill',{shape:2,shapeVariant:'pebbles',ts:new Date(Date.now()-86400000).toISOString()});assert.equal(back.record.shapeVariant,'pebbles');assert.equal(back.record.counted,false);
console.log('PASS local HTTP: variant persistence, legacy null, duration zero, history, card, idempotent retry, backfill');
