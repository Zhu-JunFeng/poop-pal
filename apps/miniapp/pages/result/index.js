const { page } = require('../../utils/page');
const { SHAPES } = require('../../shared/index');
page({ data: { result: null }, load() { const result = getApp().globalData.result; if (result)
        this.setData({ result, shape: SHAPES[result.record.shape - 1] }); }, methods: { card() { wx.navigateTo({ url: '/pages/card/index?kind=record&id=' + this.data.result.record.id }); } } });
