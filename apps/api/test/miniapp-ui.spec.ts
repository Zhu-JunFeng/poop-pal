import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root=path.resolve(__dirname,'../../miniapp');
function fixture(){
 let definition:any;const navigateBack=jest.fn(),switchTab=jest.fn(),navigateTo=jest.fn(),tab=jest.fn();
 const globals={theme:'dark',reduceMotion:true,offline:false};
 const context:any={module:{exports:{}},require:(name:string)=>name==='./theme'?{apply:jest.fn()}:{request:jest.fn(),ensureSession:async()=>true,requireLogin:()=>false},Page:(d:any)=>definition=d,getApp:()=>({globalData:globals}),getCurrentPages:()=>[],wx:{navigateBack,switchTab,navigateTo,stopPullDownRefresh:jest.fn(),showToast:jest.fn()},setTimeout,clearTimeout,Date,Promise};
 vm.runInNewContext(fs.readFileSync(path.join(root,'utils/page.js'),'utf8'),context);
 context.module.exports.page({data:{},methods:{}});
 const p:any={...definition,data:{...definition.data},getTabBar:()=>({setData:tab}),setData(patch:Record<string,unknown>){for(const[k,v]of Object.entries(patch)){const keys=k.split('.');let target=this.data;for(const key of keys.slice(0,-1))target=target[key];target[keys.at(-1)!]=v;}}};
 p.onLoad({});return {p,tab,context,navigateBack,switchTab,navigateTo};
}
test('custom confirmation cancels exactly once and never submits',async()=>{
 const {p,tab}=fixture(),success=jest.fn(),submit=jest.fn();const pending=p.showUiDialog({content:'离开队伍？',success,onSubmit:submit});
 expect(tab).toHaveBeenLastCalledWith({hidden:true});p.uiCancel();p.uiCancel();await expect(pending).resolves.toMatchObject({confirm:false});
 expect(success).toHaveBeenCalledTimes(1);expect(submit).not.toHaveBeenCalled();expect(tab).toHaveBeenLastCalledWith({hidden:false});
});
test('failed edit retains input, prevents duplicate submit, then retries',async()=>{
 const {p}=fixture();let reject!:(e:Error)=>void;const submit=jest.fn(()=>new Promise((_r,j)=>reject=j));
 const pending=p.showUiDialog({kind:'edit',value:'旧名字',onSubmit:submit});p.uiInput({detail:{value:'这句要保留'}});
 const first=p.uiConfirm();await p.uiConfirm();p.uiCancel();expect(submit).toHaveBeenCalledTimes(1);expect(p.data.uiDialog.busy).toBe(true);
 reject(Error('网络不太通'));await first;expect(p.data.uiDialog).toMatchObject({value:'这句要保留',error:'网络不太通',busy:false});
 submit.mockImplementationOnce(async()=>undefined);await p.uiConfirm();await expect(pending).resolves.toMatchObject({confirm:true,content:'这句要保留'});expect(submit).toHaveBeenCalledTimes(2);
});
test('leaving a page settles menus without running a choice and clears feedback timer',async()=>{
 jest.useFakeTimers();try{const {p}=fixture(),success=jest.fn(),fail=jest.fn();const pending=p.showUiDialog({kind:'menu',itemList:['改名字','离开队伍'],success,fail});
 p.uiChoose({detail:{index:10}});expect(p.data.uiDialog).not.toBeNull();p.celebrate('已送到');p.onHide();p.onUnload();await expect(pending).resolves.toMatchObject({cancel:true});expect(success).not.toHaveBeenCalled();expect(fail).toHaveBeenCalledTimes(1);expect(jest.getTimerCount()).toBe(0);expect(p.data.uiFeedback).toBeNull();}finally{jest.useRealTimers();}
});
test('in-page back and entries preserve the native routing contracts',async()=>{
 const {p,switchTab,navigateTo,navigateBack,context}=fixture();p.back();expect(switchTab).toHaveBeenLastCalledWith({url:'/pages/home/index'});context.getCurrentPages=()=>[{},{}];p.back();expect(navigateBack).toHaveBeenCalledTimes(1);
 p.go({currentTarget:{dataset:{page:'team'}}});expect(switchTab).toHaveBeenLastCalledWith({url:'/pages/team/index'});p.go({currentTarget:{dataset:{page:'wardrobe'}}});expect(navigateTo).toHaveBeenCalledWith({url:'/pages/wardrobe/index'});
 await p.onShow();expect(p.data.reduceMotion).toBe(true);expect(p.data.theme).toBe('dark');
});
test('every page action has an explicit recipe and light/dark original artwork',()=>{
 const catalog=require('../../miniapp/shared/ui-actions.js');const pages=JSON.parse(fs.readFileSync(path.join(root,'app.json'),'utf8')).pages;
 const ids=new Set<string>();for(const route of pages){const markup=fs.readFileSync(path.join(root,route+'.wxml'),'utf8');expect(markup).toContain('<ui-dialog ');expect(markup).toContain('reduceMotion');for(const match of markup.matchAll(/<button\b((?:"[^"]*"|[^">])*)>/g)){const id=match[1].match(/data-ui="([^"]+)"/)?.[1];expect(id).toBeTruthy();expect(ids.has(id!)).toBe(false);ids.add(id!);const recipe=catalog[id!];expect(recipe).toBeDefined();expect(recipe.page).toBe(route.split('/')[1]);if(!recipe.existingArt)for(const theme of['','dark/'])expect(fs.existsSync(path.join(root,'assets/ui',theme+recipe.icon+'.svg'))).toBe(true);}}
 expect(ids.size).toBe(Object.keys(catalog).length);expect(pages).toHaveLength(30);
});

test('pull to refresh on a local-only page finishes without a fake load error',async()=>{
 const {p,context}=fixture();await p.onPullDownRefresh();expect(p.data.error).toBe('');expect(p.data.loading).toBe(false);expect(context.wx.stopPullDownRefresh).toHaveBeenCalled();
});
test.each(['onHide','onUnload'])('late feedback after %s does not update or schedule work',lifecycle=>{
 jest.useFakeTimers();try{const {p}=fixture();p[lifecycle]();const update=jest.spyOn(p,'setData');p.celebrate('迟到的结果');expect(update).not.toHaveBeenCalled();expect(jest.getTimerCount()).toBe(0);}finally{jest.useRealTimers();}
});
test('queued dialog events are ignored after the parent has closed it',()=>{
 let d:any;vm.runInNewContext(fs.readFileSync(path.join(root,'components/ui-dialog/index.js'),'utf8'),{Component:(x:any)=>d=x});
 const p={...d.methods,data:{state:null},triggerEvent:jest.fn()};
 expect(()=>{p.cancel();p.choose({currentTarget:{dataset:{index:0}}});p.confirm();p.input({detail:{value:'late'}});}).not.toThrow();expect(p.triggerEvent).not.toHaveBeenCalled();
});

test('a failed action returning after navigation does not toast on the next page',async()=>{
 const {p,context}=fixture();let reject!:(e:Error)=>void;
 const pending=p.act(()=>new Promise((_resolve,fail)=>reject=fail));p.onHide();reject(Error('late failure'));await pending;
 expect(context.wx.showToast).not.toHaveBeenCalled();expect(p.data.busy).toBe(false);
});
