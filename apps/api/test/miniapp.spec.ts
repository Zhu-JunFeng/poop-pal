import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root = path.resolve(__dirname, '../../miniapp');
test.each(['cancelled','pending','delivered'])('resume payment uses the original order and server confirmation: %s',async state=>{
 let options:any,work:Promise<void>|undefined;const showToast=jest.fn();
 const request=jest.fn(async(path:string)=>path.endsWith('/resume')?{orderId:'original-order',parameters:{signData:'fixture'}}:{confirmed:state==='delivered',status:state==='delivered'?'delivered':'created'});
 harness('pages/shop/index.js',{'../../utils/page':{page:(value:unknown)=>options=value,request}},
  {login:(callbacks:any)=>callbacks.success({code:'fresh-code'}),showToast,requestVirtualPayment:(callbacks:any)=>state==='cancelled'?callbacks.fail({errMsg:'requestVirtualPayment:fail cancel'}):callbacks.success({})});
 const page={...options.methods,data:{...options.data,enabled:true},reload:jest.fn(async()=>{}),act:(action:()=>Promise<void>)=>{work=action();}};
 page.resume({currentTarget:{dataset:{id:'original-order'}}});
 if(state==='cancelled'){await expect(work).rejects.toMatchObject({message:'已取消，可在订单中继续支付'});expect(request).toHaveBeenCalledTimes(2);expect(showToast).not.toHaveBeenCalled();}
 else{await work;expect(request).toHaveBeenNthCalledWith(3,'/payments/orders/original-order/refresh','POST',{});expect(showToast).toHaveBeenCalledWith({title:state==='delivered'?'权益已到账':'支付确认中，请稍后查询',icon:'none'});}
 expect(request).toHaveBeenNthCalledWith(1,'/payments/session','POST',{code:'fresh-code'});
 expect(request).toHaveBeenNthCalledWith(2,'/payments/orders/original-order/resume','POST',{});
});
function harness(file: string, modules: Record<string, unknown>, wx: Record<string, unknown> = {}) { let definition: any; const globals = { theme: 'light', offline: false }; const context:any = { require: (name: string) => { if(name==='../../utils/payment'){const child={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'utils/payment.js'),'utf8'),{...context,module:child});return child.exports;} if(name==='../../utils/fortune'){const child={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'utils/fortune.js'),'utf8'),{...context,module:child,require:()=>modules['../../utils/request']});return child.exports;} if (!(name in modules))
        throw Error('Missing test module ' + name); return modules[name]; }, module: { exports: {} }, exports: {}, Page: (d: unknown) => definition = d, Component: (d: unknown) => definition = d, wx: { getStorageSync: () => '', setStorageSync: () => { }, getStorageInfoSync: () => ({ keys: [] }), stopPullDownRefresh: () => { }, ...wx }, getApp: () => ({ globalData: globals }), getCurrentPages: () => [], Date, Promise, setInterval, clearInterval, setTimeout, clearTimeout, Uint8Array }; vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), context); return { context, definition, get definitionNow() { return definition; }, globals }; }
test('page lifecycle preserves state, registers actions and renders error', async () => { const h = harness('utils/page.js', { './request': { request: () => { }, ensureSession:async()=>true,requireLogin:()=>false }, './theme': { apply: () => { } } }); const exported = h.context.module.exports as {
    page: (o: unknown) => void;
}; exported.page({ data: { value: 2 }, async load(this: any) { throw { message: 'offline' }; }, methods: { custom() { return 42; } } }); const d = h.definitionNow; const page = { ...d, setData(patch: object) { Object.assign(this.data, patch); } }; expect(page.data.value).toBe(2); expect(page.data.theme).toBe('light'); await page.reload(); expect(page.data.error).toBe('offline'); expect(page.data.loading).toBe(false); expect(page.custom()).toBe(42); });
test('record submission preserves idempotency key after uncertain network failure', async () => { const calls: any[] = []; let failure = true; const h = harness('components/record-sheet/index.js', { '../../shared/index': { SHAPES: [] }, '../../utils/request': { key: () => 'same-key-123', request: async (_p: string, _m: string, b: unknown, k: string) => { calls.push({ b, k }); if (failure)
            throw { message: 'network' }; return { record: { id: '1' } }; } } }, { navigateTo: () => { } }); const d = h.definition; const instance = { ...d.methods, data: { ...d.data, offline: false, note: '保留这句吐槽', feeling: 3 }, setData(patch: object) { Object.assign(this.data, patch); }, triggerEvent: () => { } }; await instance.save(); expect(instance.data.error).toBe('network'); expect(instance.data.note).toBe('保留这句吐槽'); expect(instance.data.feeling).toBe(3); failure = false; await instance.save(); expect(calls[0].k).toBe(calls[1].k); expect(calls[0].b.durationS).toBe(null); expect(instance.data.busy).toBe(false); });
test('quiz advances without logging in and generates result on eighth answer', () => { const shared = require('@tongtong/shared'); let opts: any, draft: any, navigated = false; harness('pages/test/index.js', { '../../utils/page': { page: (o: unknown) => opts = o }, '../../shared/index': shared, '../../utils/request': { raw: () => { throw Error('No network expected'); } } }, { setStorageSync: (_key: string, v: unknown) => draft = v, navigateTo: () => navigated = true }); const p = { ...opts.methods, data: { ...opts.data }, setData(patch: object) { Object.assign(this.data, patch); } }; for (let i = 0; i < 8; i++)
    p.answer({ currentTarget: { dataset: { value: 0 } } }); expect(navigated).toBe(true); expect(draft.answers.length).toBe(8); expect(draft.result.typeCode).toBe('A'); });
test('native shared bundle has no JSON require or hidden server content', () => { const source = fs.readFileSync(path.join(root, 'shared/index.js'), 'utf8'); expect(source).not.toContain("require('./content.json')"); const content = fs.readFileSync(path.join(root, 'shared/content.js'), 'utf8'); expect(content).not.toContain('review_snippets'); const ctx = { module: { exports: {} } }; vm.runInNewContext(content, ctx); expect(Object.keys(ctx.module.exports).sort()).toEqual(['personas', 'questions']); });
test('home enables sharing and uses a public route without incoming private parameters', () => {
    let opts: any;
    const showShareMenu = jest.fn();
    const modules = {
        '../../utils/page': { page: (o: unknown) => opts = o },
        '../../shared/index': { SHAPES: [] }, '../../utils/request': { key: () => 'key' }
    };
    harness('pages/home/index.js', modules, { showShareMenu });
    opts.onLoad({ token: 'private-token', recordId: 'private-record' });
    expect(showShareMenu).toHaveBeenCalledWith({ menus: ['shareAppMessage', 'shareTimeline'] });
    expect(opts.onShareAppMessage()).toEqual({ title: '通通派对 · 日常小事，慢慢来', path: '/pages/home/index' });
    expect(opts.onShareTimeline()).toEqual({ title: '通通派对 · 日常小事，慢慢来', query: '' });
    harness('pages/home/index.js', modules);
    expect(() => opts.onLoad()).not.toThrow();
});
test('quick record requires explicit confirmation before a write', () => {
    let opts: any, modal: any, writes = 0;
    harness('pages/home/index.js', {
        '../../utils/page': { page: (o: unknown) => opts = o, modal: (o: unknown) => modal = o },
        '../../shared/index': { SHAPES: [] }, '../../utils/request': { key: () => 'key' }
    }, { showModal: (o: unknown) => modal = o });
    const p = { ...opts.methods, setData:jest.fn(), quick: () => writes++ };
    p.quickConfirm(); expect(writes).toBe(0);
    modal.success({confirm:false}); expect(writes).toBe(0);
    p.quickConfirm(); modal.success({confirm:true}); expect(writes).toBe(1);
});
test.each(['team', 'buddies'])('%s reaction sends the chosen sticker and retains selection on failure', async (route) => {
    let opts: any, failure = true; const calls: any[] = []; const showToast = jest.fn(), celebrate=jest.fn();
    harness(`pages/${route}/index.js`, {
        '../../shared/index': {},
        '../../utils/chat-summary': require('../../miniapp/utils/chat-summary'),
        '../../utils/replies': {replyPresets:[],replyMethods:{async sendSticker(this:any,sticker:number){this.stickerKey=this.stickerKey||'retry-key';calls.push(['/records/'+this.data.reactionRecord+'/reactions','POST',{sticker},this.stickerKey]);if(failure)throw Error('offline');this.stickerKey=null;}}},
        '../../utils/member-summary': require('../../miniapp/utils/member-summary'),
        '../../utils/request': {raw:jest.fn()},
        '../../utils/page': { page: (o: unknown) => opts = o, request: async (...args: any[]) => {calls.push(args);if(failure)throw Error('offline');} }
    }, {showToast});
    const p = { ...opts.methods, celebrate, data: {...opts.data}, setData(patch: object) {Object.assign(this.data,patch);}, act: async(fn:()=>Promise<void>)=>{try{await fn();}catch{}} };
    p.openReactions({currentTarget:{dataset:{id:'record-123'}}});
    await p.react({currentTarget:{dataset:{sticker:6}}});
    expect(p.data.reactionRecord).toBe('record-123'); expect(showToast).not.toHaveBeenCalled();expect(celebrate).not.toHaveBeenCalled();
    failure=false; await p.react({currentTarget:{dataset:{sticker:6}}});
    expect(calls[1]).toEqual(calls[0]);expect(calls[1].slice(0,3)).toEqual(['/records/record-123/reactions','POST',{sticker:6}]);
    expect(p.data.reactionRecord).toBe(''); expect(celebrate).toHaveBeenCalledTimes(1);expect(celebrate).toHaveBeenCalledWith('心意送到啦','hand');
});
test('mascot interaction is local, bounded, and cancels timers on page hide', () => {
    jest.useFakeTimers();
    try {
        let opts: any; const request = jest.fn(), act = jest.fn();
        harness('pages/home/index.js', {
            '../../utils/page': {page:(o:unknown)=>opts=o,request},
            '../../shared/home-copy-v2':{interaction:['嗨']}, '../../shared/index': {SHAPES:[]}, '../../utils/request':{key:jest.fn()}
        });
        const p={...opts.methods,data:{...opts.data,me:{streak:4,todayCount:2}},act,setData(patch:object){Object.assign(this.data,patch);}};
        p.pet();p.pet();expect(p.data.petting).toBe(true);expect(p.petTaps.length).toBe(2);
        expect(request).not.toHaveBeenCalled();expect(act).not.toHaveBeenCalled();
        expect(p.data.me).toEqual({streak:4,todayCount:2});
        jest.advanceTimersByTime(800);expect(p.data.petting).toBe(false);expect(p.data.petPose).toBe('');
        expect(p.data.petMessage).not.toBe('');
        for(let i=0;i<6;i++)p.pet();const first=p.data.petAction;expect(['run','spin','fly']).toContain(first);p.pet();expect(p.data.petAction).toBe(first);jest.advanceTimersByTime(1200);for(let i=0;i<6;i++)p.pet();expect(p.data.petAction).not.toBe(first);jest.advanceTimersByTime(1200);p.data.reduceMotion=true;for(let i=0;i<6;i++)p.pet();expect(p.data.petAction).toBe('');expect(p.data.petting).toBe(false);
        p.pet();opts.onHide.call(p);expect(p.data.petMessage).toBe('');expect(jest.getTimerCount()).toBe(0);
    } finally {jest.useRealTimers();}
});

test('reduced motion is local and immediately persisted without changing server settings', () => {
    let opts: any; const request = jest.fn(), setStorageSync = jest.fn();
    const h = harness('pages/settings/index.js', {
        '../../utils/page': {page:(o:unknown)=>opts=o,request},
        '../../utils/theme': {apply:jest.fn()}, '../../utils/chat-reminders':{},'../../utils/profile':{readAvatar:jest.fn()},'../../utils/request':{clear:jest.fn()},
        '../../config': {local:true}
    }, {setStorageSync});
    const p={...opts.methods,data:{},setData(patch:object){Object.assign(this.data,patch);}};
    p.motion({detail:{value:true}});
    expect(p.data).toEqual({reduceMotion:true});
    expect(h.globals).toHaveProperty('reduceMotion',true);
    expect(setStorageSync).toHaveBeenCalledWith('reduceMotion',true);
    expect(request).not.toHaveBeenCalled();
    p.motion({detail:{value:false}});expect(p.data).toEqual({reduceMotion:false});
});

test('record overlay hides native tab bar and restores it on close', () => {
    let opts: any; const setData = jest.fn();
    harness('pages/home/index.js', {
        '../../utils/page': {page:(o:unknown)=>opts=o},
        '../../shared/home-copy-v2':{interaction:['嗨']}, '../../shared/index': {SHAPES:[]}, '../../utils/request': {key:jest.fn()}
    });
    const p={...opts.methods,data:{...opts.data},getTabBar:()=>({setData}),setData(patch:object){Object.assign(this.data,patch);}};
    p.open();expect(p.data.sheet).toBe(true);expect(setData).toHaveBeenLastCalledWith({hidden:true});
    p.close();expect(p.data.sheet).toBe(false);expect(setData).toHaveBeenLastCalledWith({hidden:false});
});

test('card save denial previews the generated image offline without reporting a save', async () => {
    let opts: any; const previewImage=jest.fn(),showToast=jest.fn(),request=jest.fn();
    harness('pages/card/index.js', {
        '../../utils/page': {page:(o:unknown)=>opts=o,request}, '../../utils/canvas':{draw:jest.fn()}
    }, {saveImageToPhotosAlbum:(o:any)=>o.fail({errMsg:'auth deny'}),previewImage,showToast});
    const p={...opts.methods,data:{file:'wxfile://poster.png',offline:true,card:{scene:'test'}},act:async(fn:()=>Promise<void>,allowOffline:boolean)=>{expect(allowOffline).toBe(true);return fn();}};
    await p.save();expect(previewImage).toHaveBeenCalledWith({urls:['wxfile://poster.png']});
    expect(showToast).toHaveBeenCalledWith({title:'长按图片保存',icon:'none'});expect(request).not.toHaveBeenCalled();
});

test('short reply retries the same key, retains rejected text and only confirms success', async () => {
    let failure=true;const calls:any[]=[];const toast=jest.fn();
    const h=harness('utils/replies.js',{'./request':{key:()=> 'stable-key',request:async(...args:any[])=>{calls.push(args);if(failure)throw Error('审核失败');}}},{showToast:toast});
    const methods=(h.context.module.exports as any).replyMethods;
    const p={...methods,data:{reactionRecord:'record-1',replyText:'写给搭子'},setData(patch:object){Object.assign(this.data,patch);},act:async(fn:()=>Promise<void>)=>{try{await fn();}catch{}}};
    await p.sendText();expect(p.data.replyText).toBe('写给搭子');expect(p.data.reactionRecord).toBe('record-1');expect(toast).not.toHaveBeenCalled();
    failure=false;await p.sendText();expect(calls[1]).toEqual(calls[0]);expect(p.data.replyText).toBe('');expect(toast).toHaveBeenCalledTimes(1);
});

test.each(['toggle','visibility'])('settings %s restores the confirmed state after failure and preserves profile drafts',async action=>{
 let opts:any;let failure=true;const request=jest.fn(async(_url:string,_method:string,body:any)=>{if(failure)throw Error('offline');return {settings:{visibility:'team',noteVisible:true,...body}};});
 harness('pages/settings/index.js',{'../../utils/page':{page:(o:any)=>opts=o,request},'../../utils/theme':{apply:jest.fn()},'../../utils/chat-reminders':{},'../../utils/profile':{readAvatar:jest.fn()},'../../utils/request':{clear:jest.fn()},'../../config':{local:true}});
 const p={...opts.methods,data:{...opts.data,settings:{visibility:'team',noteVisible:true},visibility:1,nickname:'未保存的昵称',birthday:'11-13'},reload:jest.fn(),setData(patch:object){Object.assign(this.data,patch);},act:async(fn:()=>Promise<void>)=>fn()};
 const event=action==='toggle'?{currentTarget:{dataset:{field:'noteVisible'}},detail:{value:false}}:{detail:{value:0}};
 await expect(p[action](event)).rejects.toThrow('offline');expect(p.data.settings).toEqual({visibility:'team',noteVisible:true});expect(p.data.visibility).toBe(1);
 failure=false;await p[action](event);expect(p.data.settings[action==='toggle'?'noteVisible':'visibility']).toBe(action==='toggle'?false:'self');expect(p.data.nickname).toBe('未保存的昵称');expect(p.data.birthday).toBe('11-13');expect(p.reload).not.toHaveBeenCalled();
});
