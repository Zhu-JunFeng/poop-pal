const { request, key } = require('./request');
const replyPresets = ['今天也稳稳的', '给你的日常鼓个掌', '这波默契接住了'];
const replyMethods = {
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
    wx.showToast({title:'心意送到啦',icon:'none'});
  }); }
};
module.exports={replyPresets,replyMethods};

module.exports.bonusSticker=function(me){const id=['boss-cheer','boss-cool','boss-heart'].indexOf((me.appearance||{}).sticker);return id<0?[]:[{id:id+9,name:['一起拿下','小事一桩','默契满格'][id]}];};
