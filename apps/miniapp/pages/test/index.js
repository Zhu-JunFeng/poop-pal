const { page } = require('../../utils/page');
const { content, persona, personaV2, personaV2Content } = require('../../shared/index');
const { raw,key } = require('../../utils/request');
page({ data: { version: 'legacy', questions: content.questions, index: 0, answers: [], progress: 0 }, onLoad(q) { if(q.version==='persona-12-v1')this.setData({questions:personaV2Content.questions,version:personaV2Content.version}); if (q.scene) {
        const scene = decodeURIComponent(q.scene);this.sourceScene=scene;this.eventKey=key();
        raw('/scene/' + encodeURIComponent(scene), 'GET').then(r => {raw('/scene/'+encodeURIComponent(scene)+'/events','POST',{action:'open'},{'Idempotency-Key':this.eventKey}).catch(()=>{}); if(r.kind==='buddy'){wx.navigateTo({url:'/pages/buddies/index?scene='+encodeURIComponent(scene)});return;} if (r.kind === 'team' && r.payload.code)
            wx.navigateTo({ url: '/pages/team-join/index?code=' + r.payload.code+'&scene='+encodeURIComponent(scene) }); }).catch(() => { });
    } }, methods: { answer(e) { const answers = this.data.answers.slice(0, this.data.index); answers.push(Number(e.currentTarget.dataset.value)); if (answers.length === this.data.questions.length) {
            const result = this.data.version==='legacy'?persona(answers):personaV2(answers);
            if(this.sourceScene)raw('/scene/'+encodeURIComponent(this.sourceScene)+'/events','POST',{action:'test_done'},{'Idempotency-Key':this.eventKey}).catch(()=>{});
            wx.setStorageSync('personaDraft', { answers, result, version:this.data.version });
            wx.navigateTo({ url: '/pages/persona/index' });
        }
        else
            this.setData({ answers, index: answers.length, progress: answers.length / this.data.questions.length * 100 }); }, previous() { if (this.data.index > 0)
            this.setData({ index: this.data.index - 1, progress: (this.data.index - 1) / this.data.questions.length * 100 }); } } });
