// Only fixed stage names and numeric timings are emitted. Never serialize an error message or SQL.
export class RequestTiming {
 private at=performance.now();
 phase='start';
 readonly ms:Record<string,number>={};
 mark(next:string){const now=performance.now();this.ms[this.phase]=(this.ms[this.phase]||0)+Math.round((now-this.at)*100)/100;this.at=now;this.phase=next;}
 failure(error:unknown){const code=(error as {code?:unknown})?.code;return {phase:this.phase,prismaCode:typeof code==='string'&&/^P\d{4}$/.test(code)?code:undefined};}
}
