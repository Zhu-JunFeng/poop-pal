export class RequestCancelled extends Error {}
// Bound work before it occupies database connections. Queue time is request latency.
// A client that disconnects before admission must not leave a queued write behind.
export class RequestGate {
 private active=0;
 private waiting:Array<{start:()=>void;cancel:()=>void}>=[];
 constructor(private readonly limit=8){if(!Number.isInteger(limit)||limit<1)throw Error('Invalid request concurrency');}
 async enter(signal?:AbortSignal):Promise<()=>void>{
  if(signal?.aborted)throw new RequestCancelled();
  if(this.active>=this.limit)await new Promise<void>((resolve,reject)=>{
   const item={start:()=>{signal?.removeEventListener('abort',item.cancel);resolve();},cancel:()=>{
    const index=this.waiting.indexOf(item);if(index<0)return;
    this.waiting.splice(index,1);signal?.removeEventListener('abort',item.cancel);reject(new RequestCancelled());
   }};
   this.waiting.push(item);signal?.addEventListener('abort',item.cancel,{once:true});
  });
  else this.active++;
  let released=false;
  return ()=>{if(released)return;released=true;const next=this.waiting.shift();if(next)next.start();else this.active--;};
 }
}
