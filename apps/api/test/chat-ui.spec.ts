import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root=path.resolve(__dirname,'../../miniapp');
function script(file:string,modules:Record<string,unknown>,wx:unknown={}){const module={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),{module,require:(id:string)=>modules[id],wx,console,setTimeout,clearTimeout,Date,Set});return module.exports as any;}
test.each(['team-chat','direct-chat'])('%s failure retains draft and retry reuses client message ID',async(route)=>{let opts:any;const request=jest.fn().mockRejectedValueOnce({message:'离线'}).mockResolvedValueOnce({id:'saved'});script('pages/'+route+'/index.js',{'../../utils/page':{page:(o:any)=>opts=o,request,date:()=>'',modal:jest.fn()},'../../utils/request':{key:()=> 'same-message-id'}});const p:any={...opts.methods,data:{...opts.data,draft:'  和队友说句话  '},teamId:'team',setData(v:any){Object.assign(this.data,v);}};p.poll=jest.fn().mockResolvedValue(undefined);await p.submit({clientId:'same-message-id',text:p.data.draft.trim()});expect(p.data.draft).toBe('  和队友说句话  ');expect(p.data.pending[0].status).toContain('失败');expect(p.poll).not.toHaveBeenCalled();await p.submit(p.data.pending[0]);expect(request.mock.calls[1][2].clientId).toBe(request.mock.calls[0][2].clientId);expect(p.data.pending).toEqual([]);expect(p.data.draft).toBe('');expect(p.poll).toHaveBeenCalledTimes(1);});
test('single team guard blocks existing couple and leaves empty accounts available',async()=>{const request=jest.fn().mockResolvedValueOnce({pal:null,couple:{id:'couple'}}).mockResolvedValueOnce({pal:null,couple:null,palTeams:[]});const wx={showToast:jest.fn(),switchTab:jest.fn()};const {guard}=script('utils/single-team.js',{'./request':{request}},wx);expect(await guard()).toBe(false);expect(wx.switchTab).toHaveBeenCalledWith({url:'/pages/team/index'});expect(await guard()).toBe(true);expect(request.mock.calls.every(x=>x[0]==='/teams/mine')).toBe(true);});

test('private chat uses separate endpoints and hides composer after membership revocation',async()=>{let opts:any;script('pages/direct-chat/index.js',{'../../utils/page':{page:(o:any)=>opts=o,request:jest.fn().mockRejectedValue({status:403,message:'已退队'}),date:()=>'',modal:jest.fn()},'../../utils/request':{key:()=> 'message-id'}});const p:any={...opts.methods,data:{...opts.data,items:[{id:'old'}],pending:[{id:'pending'}]},running:true,teamId:'private',setData(v:any){Object.assign(this.data,v);}};await p.poll();expect(p.running).toBe(false);expect(p.data.items).toEqual([]);expect(p.data.unavailable).toBe(true);});
test('private read failure does not spin retries',async()=>{let opts:any;const request=jest.fn().mockRejectedValue({message:'离线'});script('pages/direct-chat/index.js',{'../../utils/page':{page:(o:any)=>opts=o,request,date:()=>'',modal:jest.fn()},'../../utils/request':{key:()=> 'message-id'}});const p:any={...opts.methods,running:true,readSeq:3,ackedSeq:1,teamId:'private'};await p.markRead();expect(request).toHaveBeenCalledTimes(1);});

test('settings chat reminders retain per-conversation preferences and separate labels',async()=>{
 const request=jest.fn().mockResolvedValueOnce({items:[{teamId:'t',notify:true}]}).mockResolvedValueOnce({items:[{chatId:'d',nickname:'阿峰',notify:false}]});
 const helper=script('utils/chat-reminders.js',{'./request':{request}});
 const items=await helper.loadChatReminders([{key:'direct_chat'}]);
 expect(items[0]).toMatchObject({enabled:true,available:false,path:'/teams/t/messages/prefs'});
 expect(items[1]).toMatchObject({enabled:false,available:true,label:'与 阿峰 的私聊'});
});
test('reminder rejection does not grant or change preference; disabling only touches chosen chat',async()=>{
 const request=jest.fn().mockResolvedValue({});const wx={requestSubscribeMessage:({success}:any)=>success({template:'reject'})};
 const helper=script('utils/chat-reminders.js',{'./request':{request}},wx);const item={template:'direct_chat',path:'/direct-chats/d/prefs'};
 expect(await helper.enableChatReminder(item,[{key:'direct_chat',id:'template'}])).toBe(false);expect(request).not.toHaveBeenCalled();
 await helper.disableChatReminder(item);expect(request.mock.calls).toEqual([[item.path,'PUT',{enabled:false}]]);
});
test('accepted reminder saves grant before preference and propagates persistence failure',async()=>{
 const request=jest.fn().mockResolvedValueOnce({}).mockRejectedValueOnce({message:'保存失败'});const wx={requestSubscribeMessage:({success}:any)=>success({template:'accept'})};
 const helper=script('utils/chat-reminders.js',{'./request':{request}},wx);
 await expect(helper.enableChatReminder({template:'direct_chat',path:'/direct-chats/d/prefs'},[{key:'direct_chat',id:'template'}])).rejects.toMatchObject({message:'保存失败'});
 expect(request.mock.calls[0]).toEqual(['/notify/grant','POST',{template:'direct_chat'}]);
});
