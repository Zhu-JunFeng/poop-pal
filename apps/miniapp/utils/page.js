const { apply } = require('./theme');
const { request, requireLogin, ensureSession } = require('./request');
function page(options) { const load = options.load; const onLoad = options.onLoad; const onShow = options.onShow; const onHide=options.onHide,onUnload=options.onUnload; Page({ ...options, data: { showPageBack: false, theme: 'light', reduceMotion: false, offline: false, loading: false, error: '', uiDialog:null, uiFeedback:null, ...options.data }, onLoad(q) { this._uiDestroyed=false;this._uiVisible=true; this.query = q || {}; if (onLoad)
        onLoad.call(this, q); }, async onShow() { this._uiVisible=true;if(!['pages/login/index','pages/test/index','pages/persona/index'].includes(this.route)){try{await ensureSession();if(requireLogin())return;}catch(e){this.setData({loading:false,error:e.message||'连接失败，请重试'});return;}} this._uiVisible=true;this.setData({ showPageBack: getCurrentPages().length <= 1, theme: getApp().globalData.theme, reduceMotion: !!getApp().globalData.reduceMotion, offline: getApp().globalData.offline }); apply(getApp().globalData.theme); if (this.getTabBar && this.getTabBar())
        this.getTabBar().setData({ theme: getApp().globalData.theme, selected: this.route, chatUnread:getApp().globalData.chatUnread||0, hidden: !!(this.data.sheet || this.data.reactionRecord || this.data.uiDialog) }); if (onShow)
        onShow.call(this); if (load)
        this.reload(); }, async reload() { if(!['pages/login/index','pages/test/index','pages/persona/index'].includes(this.route)){try{await ensureSession();if(requireLogin())return;}catch(e){this.setData({loading:false,error:e.message||'连接失败，请重试'});return;}}if(typeof load!=='function'){wx.stopPullDownRefresh();return;}this.setData({ loading: true, error: '' }); try {
        await load.call(this);
    }
    catch (e) {
        this.setData({ error: e.message || '加载失败' });
    }
    finally {
        this.setData({ loading: false });
        wx.stopPullDownRefresh();
    } }, onHide(){this._uiVisible=false;dismissUi(this,true);if(onHide)onHide.call(this);},onUnload(){this._uiVisible=false;this._uiDestroyed=true;dismissUi(this,true);if(onUnload)onUnload.call(this);}, ...uiMethods, onPullDownRefresh() { return this.reload(); }, async act(fn, allowOffline = false) { if (this.data.busy || (this.data.offline && !allowOffline))
        return; this.setData({ busy: true }); try {
        return await fn();
    }
    catch (e) {
        if(!this._uiDestroyed&&this._uiVisible!==false)wx.showToast({ title: e.message || '操作失败', icon: 'none' });
    }
    finally {
        if(!this._uiDestroyed)this.setData({ busy: false });
    } }, go(e) { const path = e.currentTarget.dataset.page; const tabs = ['home', 'team', 'hall', 'me']; const url = '/pages/' + path + '/index'; if (tabs.includes(path))
        wx.switchTab({ url });
    else
        wx.navigateTo({ url }); }, back() { if (getCurrentPages().length > 1)
        wx.navigateBack();
    else
        wx.switchTab({ url: '/pages/home/index' }); }, field(e) { this.setData({ [e.currentTarget.dataset.field]: e.detail.value }); }, ...options.methods }); }
function date(ts) { const d = new Date(new Date(ts).getTime() + 8 * 3600000); const now = new Date(Date.now() + 8 * 3600000); const time = d.toISOString().slice(11, 16); if (d.toISOString().slice(0, 10) === now.toISOString().slice(0, 10))
    return (d.getUTCHours() < 4 ? '昨晚 ' : '今天 ') + time; return d.toISOString().slice(5, 10) + ' ' + time; }
function confirm(content) { return new Promise(resolve => modal({ title: '再确认一下', content, success: r => resolve(r.confirm), fail: () => resolve(false) })); }
module.exports = { page, request, date, confirm, modal, actionSheet };

// UI-only callback state stays outside setData; closing or leaving settles it once.
function syncUiTab(p){if(p.getTabBar&&p.getTabBar())p.getTabBar().setData({hidden:!!(p.data.sheet||p.data.reactionRecord||p.data.uiDialog)});}
function finishUi(p,result,interrupted=false){const pending=p._uiPending;if(!pending)return;p._uiPending=null;if(!p._uiDestroyed){p.setData({uiDialog:null});syncUiTab(p);}pending.resolve(result);if(interrupted||(pending.options.kind==='menu'&&result.cancel)){if(pending.options.fail)pending.options.fail({errMsg:'cancel'});}else if(pending.options.success)pending.options.success(result);}
function dismissUi(p,interrupted){finishUi(p,{confirm:false,cancel:true},interrupted);clearTimeout(p._uiFeedbackTimer);if(!p._uiDestroyed&&p.data.uiFeedback)p.setData({uiFeedback:null});}
const uiMethods={
 showUiDialog(options){if(typeof this.resetPet==='function')this.resetPet();finishUi(this,{confirm:false,cancel:true},true);const kind=options.kind||(options.editable?'edit':'confirm');const state={kind,title:options.title||'再确认一下',content:options.content||'',value:options.value||'',placeholder:options.placeholderText||'',maxlength:options.maxlength||140,showCancel:options.showCancel!==false,cancelText:options.cancelText||'取消',confirmText:options.confirmText||'确定',busy:false,error:'',items:(options.itemList||[]).map((label,i)=>({label,icon:/退出|离开|移出|解散/.test(label)?'shield':/名字/.test(label)?'pencil':/队徽/.test(label)?'smile':/队长/.test(label)?'ribbon':/复制|码/.test(label)?'link':['friends','leaf','ticket'][i%3],danger:/退出|离开|移出|解散/.test(label)}))};this.setData({uiDialog:state});syncUiTab(this);return new Promise(resolve=>{this._uiPending={resolve,options:{...options,kind}};});},
 uiCancel(){if(this.data.uiDialog&&!this.data.uiDialog.busy)finishUi(this,{confirm:false,cancel:true});},
 uiChoose(e){if(!this.data.uiDialog||this.data.uiDialog.busy)return;const index=e.detail.index;if(!Number.isInteger(index)||!this.data.uiDialog.items[index])return;finishUi(this,{tapIndex:index,confirm:true,cancel:false});},
 uiInput(e){if(this.data.uiDialog&&!this.data.uiDialog.busy)this.setData({'uiDialog.value':e.detail.value,'uiDialog.error':''});},
 async uiConfirm(){const pending=this._uiPending,state=this.data.uiDialog;if(!pending||!state||state.busy)return;const content=state.value;if(!pending.options.onSubmit){finishUi(this,{confirm:true,cancel:false,content});return;}this.setData({'uiDialog.busy':true,'uiDialog.error':''});try{await pending.options.onSubmit(content);if(this._uiPending===pending)finishUi(this,{confirm:true,cancel:false,content});}catch(e){if(this._uiPending===pending&&!this._uiDestroyed)this.setData({'uiDialog.busy':false,'uiDialog.error':e.message||'没能保存，请再试一次'});}},
 celebrate(text,icon='hand'){if(this._uiDestroyed||this._uiVisible===false)return;clearTimeout(this._uiFeedbackTimer);this.setData({uiFeedback:{text,icon}});this._uiFeedbackTimer=setTimeout(()=>{if(!this._uiDestroyed)this.setData({uiFeedback:null});},1400);}
};
function modal(options){const pages=getCurrentPages(),p=pages[pages.length-1];return p&&p.showUiDialog?p.showUiDialog(options):wx.showModal(options);}
function actionSheet(options){const pages=getCurrentPages(),p=pages[pages.length-1];return p&&p.showUiDialog?p.showUiDialog({...options,kind:'menu',title:options.title||'小队事务'}):wx.showActionSheet(options);}
