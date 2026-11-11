const { apply } = require('./theme');
const { request } = require('./request');
function page(options) { const load = options.load; const onLoad = options.onLoad; const onShow = options.onShow; Page({ ...options, data: { theme: 'light', reduceMotion: false, offline: false, loading: false, error: '', ...options.data }, onLoad(q) { this.query = q || {}; if (onLoad)
        onLoad.call(this, q); }, onShow() { this.setData({ theme: getApp().globalData.theme, reduceMotion: !!getApp().globalData.reduceMotion, offline: getApp().globalData.offline }); apply(getApp().globalData.theme); if (this.getTabBar && this.getTabBar())
        this.getTabBar().setData({ theme: getApp().globalData.theme, selected: this.route, hidden: !!(this.data.sheet || this.data.reactionRecord) }); if (onShow)
        onShow.call(this); if (load)
        this.reload(); }, async reload() { this.setData({ loading: true, error: '' }); try {
        await load.call(this);
    }
    catch (e) {
        this.setData({ error: e.message || '加载失败' });
    }
    finally {
        this.setData({ loading: false });
        wx.stopPullDownRefresh();
    } }, onPullDownRefresh() { this.reload(); }, async act(fn, allowOffline = false) { if (this.data.busy || (this.data.offline && !allowOffline))
        return; this.setData({ busy: true }); try {
        return await fn();
    }
    catch (e) {
        wx.showToast({ title: e.message || '操作失败', icon: 'none' });
    }
    finally {
        this.setData({ busy: false });
    } }, go(e) { const path = e.currentTarget.dataset.page; const tabs = ['home', 'team', 'hall', 'me']; const url = '/pages/' + path + '/index'; if (tabs.includes(path))
        wx.switchTab({ url });
    else
        wx.navigateTo({ url }); }, back() { if (getCurrentPages().length > 1)
        wx.navigateBack();
    else
        wx.switchTab({ url: '/pages/home/index' }); }, field(e) { this.setData({ [e.currentTarget.dataset.field]: e.detail.value }); }, ...options.methods }); }
function date(ts) { const d = new Date(new Date(ts).getTime() + 8 * 3600000); const now = new Date(Date.now() + 8 * 3600000); const time = d.toISOString().slice(11, 16); if (d.toISOString().slice(0, 10) === now.toISOString().slice(0, 10))
    return (d.getUTCHours() < 4 ? '昨晚 ' : '今天 ') + time; return d.toISOString().slice(5, 10) + ' ' + time; }
function confirm(content) { return new Promise(resolve => wx.showModal({ title: '再确认一下', content, success: r => resolve(r.confirm), fail: () => resolve(false) })); }
module.exports = { page, request, date, confirm };
