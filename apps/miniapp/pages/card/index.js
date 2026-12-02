const { page, request } = require('../../utils/page');
const { draw } = require('../../utils/canvas');
page({ data: { file: '', card: null }, async load() { const card = await request('/cards', 'POST', { kind: this.query.kind || 'record', ...(this.query.fortuneDate?{fortuneDate:decodeURIComponent(this.query.fortuneDate),fortuneVersion:decodeURIComponent(this.query.fortuneVersion||''),fortuneAt:decodeURIComponent(this.query.fortuneAt||'')}:{}), ...(this.query.month?{month:this.query.month}:{}), ...(this.query.version?{version:this.query.version}:{}), ...(this.query.id ? { id: this.query.id } : {}) }); this.setData({ card }); await new Promise(resolve => wx.nextTick(resolve)); const canvas = await new Promise((resolve, reject) => this.createSelectorQuery().select('#poster').fields({ node: true, size: true }).exec(r => r[0] ? resolve(r[0].node) : reject({ message: '画布尚未准备好' }))); await draw(canvas, card); const file = await new Promise((resolve, reject) => wx.canvasToTempFilePath({ canvas, destWidth: canvas.width*2, destHeight: canvas.height*2, success: r => resolve(r.tempFilePath), fail: reject }, this)); this.setData({ file }); request('/share/track', 'POST', { scene: card.scene, action: 'card_gen' }).catch(() => { }); }, methods: { save() { return this.act(async () => { if (!this.data.file)
            return; try {
            await new Promise((resolve, reject) => wx.saveImageToPhotosAlbum({ filePath: this.data.file, success: resolve, fail: reject }));
            this.celebrate?this.celebrate('已存到相册','frame'):wx.showToast({ title: '已存到相册', icon: 'success' });
            request('/share/track', 'POST', { scene: this.data.card.scene, action: 'card_save' }).catch(() => { });
        }
        catch {
            wx.previewImage({ urls: [this.data.file] });
            wx.showToast({ title: '长按图片保存', icon: 'none' });
        } }, true); }, preview() { if (this.data.file)
            wx.previewImage({ urls: [this.data.file] }); } } });
