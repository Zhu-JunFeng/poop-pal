import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root = path.resolve(__dirname, '../../miniapp');
function harness(file: string, modules: Record<string, unknown>, wx: Record<string, unknown> = {}) { let definition: any; const globals = { theme: 'light', offline: false }; const context = { require: (name: string) => { if (!(name in modules))
        throw Error('Missing test module ' + name); return modules[name]; }, module: { exports: {} }, exports: {}, Page: (d: unknown) => definition = d, Component: (d: unknown) => definition = d, wx: { getStorageSync: () => '', setStorageSync: () => { }, getStorageInfoSync: () => ({ keys: [] }), stopPullDownRefresh: () => { }, ...wx }, getApp: () => ({ globalData: globals }), getCurrentPages: () => [], Date, Promise, setInterval, clearInterval, setTimeout, clearTimeout, Uint8Array }; vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), context); return { context, definition, get definitionNow() { return definition; }, globals }; }
test('page lifecycle preserves state, registers actions and renders error', async () => { const h = harness('utils/page.js', { './request': { request: () => { } }, './theme': { apply: () => { } } }); const exported = h.context.module.exports as {
    page: (o: unknown) => void;
}; exported.page({ data: { value: 2 }, async load(this: any) { throw { message: 'offline' }; }, methods: { custom() { return 42; } } }); const d = h.definitionNow; const page = { ...d, setData(patch: object) { Object.assign(this.data, patch); } }; expect(page.data.value).toBe(2); expect(page.data.theme).toBe('light'); await page.reload(); expect(page.data.error).toBe('offline'); expect(page.data.loading).toBe(false); expect(page.custom()).toBe(42); });
test('record submission preserves idempotency key after uncertain network failure', async () => { const calls: any[] = []; let failure = true; const h = harness('components/record-sheet/index.js', { '../../shared/index': { SHAPES: [] }, '../../utils/request': { key: () => 'same-key-123', request: async (_p: string, _m: string, b: unknown, k: string) => { calls.push({ b, k }); if (failure)
            throw { message: 'network' }; return { record: { id: '1' } }; } } }, { navigateTo: () => { } }); const d = h.definition; const instance = { ...d.methods, data: { ...d.data, offline: false, note: '保留这句吐槽', feeling: 3 }, setData(patch: object) { Object.assign(this.data, patch); }, triggerEvent: () => { } }; await instance.save(); expect(instance.data.error).toBe('network'); expect(instance.data.note).toBe('保留这句吐槽'); expect(instance.data.feeling).toBe(3); failure = false; await instance.save(); expect(calls[0].k).toBe(calls[1].k); expect(calls[0].b.durationS).toBe(null); expect(instance.data.busy).toBe(false); });
test('quiz advances without logging in and generates result on eighth answer', () => { const shared = require('@tongtong/shared'); let opts: any, draft: any, navigated = false; harness('pages/test/index.js', { '../../utils/page': { page: (o: unknown) => opts = o }, '../../shared/index': shared, '../../utils/request': { raw: () => { throw Error('No network expected'); } } }, { setStorageSync: (_key: string, v: unknown) => draft = v, navigateTo: () => navigated = true }); const p = { ...opts.methods, data: { ...opts.data }, setData(patch: object) { Object.assign(this.data, patch); } }; for (let i = 0; i < 8; i++)
    p.answer({ currentTarget: { dataset: { value: 0 } } }); expect(navigated).toBe(true); expect(draft.answers.length).toBe(8); expect(draft.result.typeCode).toBe('A'); });
test('native shared bundle has no JSON require or hidden server content', () => { const source = fs.readFileSync(path.join(root, 'shared/index.js'), 'utf8'); expect(source).not.toContain("require('./content.json')"); const content = fs.readFileSync(path.join(root, 'shared/content.js'), 'utf8'); expect(content).not.toContain('review_snippets'); const ctx = { module: { exports: {} } }; vm.runInNewContext(content, ctx); expect(Object.keys(ctx.module.exports).sort()).toEqual(['personas', 'questions']); });
test('quick record requires explicit confirmation before a write', () => {
    let opts: any, modal: any, writes = 0;
    harness('pages/home/index.js', {
        '../../utils/page': { page: (o: unknown) => opts = o },
        '../../shared/index': { SHAPES: [] }, '../../utils/request': { key: () => 'key' }
    }, { showModal: (o: unknown) => modal = o });
    const p = { ...opts.methods, quick: () => writes++ };
    p.quickConfirm(); expect(writes).toBe(0);
    modal.success({confirm:false}); expect(writes).toBe(0);
    p.quickConfirm(); modal.success({confirm:true}); expect(writes).toBe(1);
});
test.each(['team', 'buddies'])('%s reaction sends the chosen sticker and retains selection on failure', async (route) => {
    let opts: any, failure = true; const calls: any[] = []; const showToast = jest.fn();
    harness(`pages/${route}/index.js`, {
        '../../shared/index': {},
        '../../utils/replies': {replyPresets:[],replyMethods:{}},
        '../../utils/request': {raw:jest.fn()},
        '../../utils/page': { page: (o: unknown) => opts = o, request: async (...args: any[]) => {calls.push(args);if(failure)throw Error('offline');} }
    }, {showToast});
    const p = { ...opts.methods, data: {...opts.data}, setData(patch: object) {Object.assign(this.data,patch);}, act: async(fn:()=>Promise<void>)=>{try{await fn();}catch{}} };
    p.openReactions({currentTarget:{dataset:{id:'record-123'}}});
    await p.react({currentTarget:{dataset:{sticker:6}}});
    expect(p.data.reactionRecord).toBe('record-123'); expect(showToast).not.toHaveBeenCalled();
    failure=false; await p.react({currentTarget:{dataset:{sticker:6}}});
    expect(calls[1]).toEqual(['/records/record-123/reactions','POST',{sticker:6}]);
    expect(p.data.reactionRecord).toBe(''); expect(showToast).toHaveBeenCalledTimes(1);
});
test('mascot interaction is local, bounded, and cancels timers on page hide', () => {
    jest.useFakeTimers();
    try {
        let opts: any; const request = jest.fn(), act = jest.fn();
        harness('pages/home/index.js', {
            '../../utils/page': {page:(o:unknown)=>opts=o,request},
            '../../shared/index': {SHAPES:[]}, '../../utils/request':{key:jest.fn()}
        });
        const p={...opts.methods,data:{...opts.data,me:{streak:4,todayCount:2}},act,setData(patch:object){Object.assign(this.data,patch);}};
        p.pet();p.pet();expect(p.data.petting).toBe(true);expect(p.petTurn).toBe(1);
        expect(request).not.toHaveBeenCalled();expect(act).not.toHaveBeenCalled();
        expect(p.data.me).toEqual({streak:4,todayCount:2});
        jest.advanceTimersByTime(350);expect(p.data.petting).toBe(false);expect(p.data.petPose).toBe('');
        expect(p.data.petMessage).not.toBe('');
        p.pet();opts.onHide.call(p);expect(p.data.petMessage).toBe('');expect(jest.getTimerCount()).toBe(0);
    } finally {jest.useRealTimers();}
});

test('reduced motion is local and immediately persisted without changing server settings', () => {
    let opts: any; const request = jest.fn(), setStorageSync = jest.fn();
    const h = harness('pages/settings/index.js', {
        '../../utils/page': {page:(o:unknown)=>opts=o,request},
        '../../utils/theme': {apply:jest.fn()}, '../../utils/request':{clear:jest.fn()},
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
        '../../shared/index': {SHAPES:[]}, '../../utils/request': {key:jest.fn()}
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
