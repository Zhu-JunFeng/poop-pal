const { request, key } = require('./request');
const replyPresets = ['今天也稳稳的', '给你的日常鼓个掌', '这波默契接住了'];
const replyMethods = {
  async sendSticker(sticker) {
    const fingerprint=this.data.reactionRecord+'\n'+sticker;
    if(this.stickerFingerprint!==fingerprint){this.stickerFingerprint=fingerprint;this.stickerKey=null;}
    this.stickerKey=this.stickerKey||key();
    await request('/records/'+this.data.reactionRecord+'/reactions','POST',{sticker},this.stickerKey);
    this.stickerKey=null;
  },
  replyInput(e) { this.setData({replyText:e.detail.value}); this.replyKey=null; },
  replyPreset(e) { this.setData({replyText:replyPresets[Number(e.currentTarget.dataset.index)]}); this.replyKey=null; },
  sendText() { return this.act(async()=>{
    const text=this.data.replyText.trim(); if(!text) throw {message:'先写一句再发送'};
    const fingerprint=this.data.reactionRecord+'\n'+text;
    if(this.replyFingerprint!==fingerprint){this.replyFingerprint=fingerprint;this.replyKey=null;}
    this.replyKey=this.replyKey||key();
    await request('/records/'+this.data.reactionRecord+'/reactions','POST',{text},this.replyKey);
    this.replyKey=null;this.setData({reactionRecord:'',replyText:''});
    if(this.getTabBar&&this.getTabBar())this.getTabBar().setData({hidden:false});
    this.celebrate?this.celebrate('心意送到啦','hand'):wx.showToast({title:'心意送到啦',icon:'none'});
  }); }
};
module.exports={replyPresets,replyMethods};

module.exports.bonusSticker=function(me){const id=['boss-cheer','boss-cool','boss-heart'].indexOf((me.appearance||{}).sticker);const owned=id<0?[]:[{id:id+9,name:['一起拿下','小事一桩','默契满格'][id]}];return owned.concat((me.appearance||{}).pack==='sticker-party-pack'?['来打个招呼','开心收下','今天不错','休息一下','一起陪伴','让我想想','小小酷一下','默契到位'].map((name,i)=>({id:i+12,name})):[]);};
