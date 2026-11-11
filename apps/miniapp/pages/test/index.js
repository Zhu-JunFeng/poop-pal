const { page } = require('../../utils/page');
const { content, persona } = require('../../shared/index');
const { raw } = require('../../utils/request');
page({ data: { questions: content.questions, index: 0, answers: [], progress: 0 }, onLoad(q) { if (q.scene) {
        const scene = decodeURIComponent(q.scene);
        raw('/scene/' + encodeURIComponent(scene), 'GET').then(r => { if (r.kind === 'team' && r.payload.code)
            wx.navigateTo({ url: '/pages/team-join/index?code=' + r.payload.code }); }).catch(() => { });
    } }, methods: { answer(e) { const answers = this.data.answers.slice(0, this.data.index); answers.push(Number(e.currentTarget.dataset.value)); if (answers.length === 8) {
            const result = persona(answers);
            wx.setStorageSync('personaDraft', { answers, result });
            wx.navigateTo({ url: '/pages/persona/index' });
        }
        else
            this.setData({ answers, index: answers.length, progress: answers.length / 8 * 100 }); }, previous() { if (this.data.index > 0)
            this.setData({ index: this.data.index - 1, progress: (this.data.index - 1) / 8 * 100 }); } } });
