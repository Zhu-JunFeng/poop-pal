const { SHAPES, SHAPE_VARIANTS } = require('../../shared/index');
const { request, key } = require('../../utils/request');
Component({ properties: { theme: {type:String,value:'light'}, timer: { type: Object, value: null, observer() { this._key = null; } }, visible: Boolean, reduceMotion: Boolean, offline: Boolean, backfill: Boolean }, data: { shapes: SHAPES.map(s=>({...s,shape:s.id,variant:null,selection:String(s.id)})), expanded: false, selection: '1', shapeVariant: null, shape: 1, feeling: null, feelings: ['很顺', '还好', '一般', '费劲', '说不清'], details: false, duration: '', note: '', placeTag: null, places: ['未填写', '公司', '家里', '学校', '其他', '在途中', '看电影', '户外/露营', '探亲', '健身', '酒店'], placeIndex: 0, ts: '', busy: false, error: '' }, methods: { toggleShapes() { if(this.data.busy)return; const expanded=!this.data.expanded; if(!expanded&&this.data.shapeVariant)return; this.setData({expanded, shapes:[...SHAPES.map(s=>({...s,shape:s.id,variant:null,selection:String(s.id)})), ...(expanded?SHAPE_VARIANTS.map(s=>({...s,variant:s.id,selection:s.id})):[])]}); }, keyboard(e) { this.setData({keyboardHeight:e.detail.height||0}); }, close() { if (!this.data.busy)
            this.triggerEvent('close'); }, choose(e) { if (this.data.busy) return; const item=this.data.shapes.find(s=>s.selection===String(e.currentTarget.dataset.id)); if(!item)return; this.setData({ shape: item.shape, shapeVariant:item.variant, selection:item.selection }); this._key = null; }, feel(e) { if (this.data.busy) return; const v = Number(e.currentTarget.dataset.id); this.setData({ feeling: this.data.feeling === v ? null : v }); this._key = null; }, more() { if (this.data.busy) return; this.setData({ details: !this.data.details }); }, field(e) { if (this.data.busy) return; this.setData({ [e.currentTarget.dataset.field]: e.detail.value }); this._key = null; }, place(e) { if (this.data.busy) return; this.setData({ placeIndex: Number(e.detail.value), placeTag: [null, 'office', 'home', 'school', 'other', 'travel', 'cinema', 'outdoor', 'family', 'gym', 'hotel'][e.detail.value] }); this._key = null; }, stop() { }, async save() { if (this.data.busy || this.data.offline)
            return; const d = this.data; this.setData({ busy: true, error: '' }); try {
            const body = { shape: d.shape, shapeVariant: d.shapeVariant, feeling: d.feeling, durationS: d.duration === '' ? null : Math.min(1800, Math.round(Number(d.duration) * 60)), placeTag: d.placeTag, note: d.note || null };
            if (!d.backfill && d.timer && d.timer.endedAt) body.timerId = d.timer.id;
            if (d.ts)
                body.ts = new Date(d.ts + 'T12:00:00+08:00').toISOString();
            if (d.backfill && !d.ts)
                throw { message: '请选择补记日期' };
            this._key = this._key || key();
            const result = await request(d.backfill ? '/records/backfill' : '/records', 'POST', body, this._key);
            getApp().globalData.result = result;
            this._key = null;
            this.triggerEvent('saved', result);
            this.setData({ note: '', duration: '', feeling: null, placeIndex: 0, placeTag: null });
            wx.navigateTo({ url: '/pages/result/index' });
        }
        catch (e) {
            this.setData({ error: e.message || '保存失败' });
        }
        finally {
            this.setData({ busy: false });
        } } } });
