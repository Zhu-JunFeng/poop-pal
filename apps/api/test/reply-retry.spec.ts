import fs from 'node:fs';import vm from 'node:vm';import path from 'node:path';
test('sticker retries reuse identity but successful repeat creates a new intent',async()=>{
 const calls:string[]=[];let fail=true,n=0;const module={exports:{} as any};
 vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../miniapp/utils/replies.js'),'utf8'),{module,require:()=>({key:()=>String(++n),request:async(_p:string,_m:string,_b:unknown,key:string)=>{calls.push(key);if(fail)throw Error('offline');}})});
 const page={...module.exports.replyMethods,data:{reactionRecord:'r'}};
 await expect(page.sendSticker(1)).rejects.toThrow('offline');fail=false;await page.sendSticker(1);await page.sendSticker(1);
 expect(calls).toEqual(['1','1','2']);
});
test('chat preview only uses active team and friendly sticker label',()=>{
 const {chatSummary}=require('../../miniapp/utils/chat-summary');
 expect(chatSummary([{teamId:'other',summary:'private'}],'mine')).toBe('');
 expect(chatSummary([{teamId:'mine',summary:'[贴纸]'}],'mine')).toBe('最近消息：一张贴纸');
});
