import {RequestGate} from '../src/request-gate';
test('bounded FIFO admission and idempotent release keep later work progressing',async()=>{
 const gate=new RequestGate(2),a=await gate.enter(),b=await gate.enter(),order:number[]=[];
 const c=gate.enter().then(release=>{order.push(3);return release;});
 const d=gate.enter().then(release=>{order.push(4);return release;});
 await Promise.resolve();expect(order).toEqual([]);
 a();a();const cr=await c;expect(order).toEqual([3]);
 b();const dr=await d;expect(order).toEqual([3,4]);
 cr();dr();const again=await gate.enter();again();
});
test('failure cleanup releases capacity for the next request',async()=>{
 const gate=new RequestGate(1),release=await gate.enter();let entered=false;
 const next=gate.enter().then(r=>{entered=true;r();});
 try{throw Error('request failed');}catch{}finally{release();}
 await next;expect(entered).toBe(true);
});

test('disconnected queued requests are removed without consuming a slot',async()=>{
 const gate=new RequestGate(1),release=await gate.enter(),client=new AbortController();
 const cancelled=gate.enter(client.signal),rejected=expect(cancelled).rejects.toThrow();
 const next=gate.enter();client.abort();await rejected;release();const done=await next;done();
 const available=await gate.enter();available();
});
test('already disconnected requests never enter',async()=>{
 const gate=new RequestGate(1),client=new AbortController();client.abort();
 await expect(gate.enter(client.signal)).rejects.toThrow();const release=await gate.enter();release();
});
