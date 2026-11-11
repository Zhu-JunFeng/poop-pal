const { page, request } = require('../../utils/page');
page({ data: { result: null }, async load() { const draft = wx.getStorageSync('personaDraft'); if (draft)
        this.setData({ result: draft.result });
    else
        this.setData({ result: await request('/persona/result') }); }, methods: { save() { this.act(async () => { const draft = wx.getStorageSync('personaDraft'); if (draft)
            await request('/persona/submit', 'POST', { answers: draft.answers }); wx.navigateTo({ url: '/pages/card/index?kind=persona' }); }); } } });
