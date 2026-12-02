const { page } = require('../../utils/page');
const { SHAPES, shapeLook } = require('../../shared/index');
page({ data: { result: null }, load() { const result = getApp().globalData.result; if (result)
        this.setData({ result, shape: shapeLook(result.record.shape, result.record.shapeVariant) }); }, methods: { card() { wx.navigateTo({ url: '/pages/card/index?kind=record&id=' + this.data.result.record.id }); } } });
