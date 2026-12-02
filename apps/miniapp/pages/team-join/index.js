const {modal,actionSheet}=require('../../utils/page');
const { page, request } = require('../../utils/page');
page({ data: { code: '', preview: null }, onLoad(q) { if (q.code)
        this.setData({ code: q.code });this.sourceScene=q.scene||null; }, methods: { preview() { this.act(async () => this.setData({ preview: await request('/teams/preview?code=' + encodeURIComponent(this.data.code.toUpperCase())) })); }, join() { this.act(async () => { if(!await require('../../utils/single-team').guard())return; const r = await request('/teams/join', 'POST', { code: this.data.code.toUpperCase(),...(this.sourceScene?{scene:this.sourceScene}:{}) }); if (r.needApproval)
            modal({ title: '申请已送达', content: '等队长点头，再一起记录。', showCancel: false, success: () => wx.switchTab({ url: '/pages/team/index' }) });
        else
            wx.switchTab({ url: '/pages/team/index' }); }); } } });
