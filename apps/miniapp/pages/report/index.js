const { page, request, date } = require('../../utils/page');
page({ data: { report: null }, async load() { const report = await request('/teams/' + this.query.id + '/report'); this.setData({ report, range: report ? date(report.start) + ' — ' + date(report.end) : '' }); }, methods: { card() { wx.navigateTo({ url: '/pages/card/index?kind=report&id=' + this.query.id }); } } });
