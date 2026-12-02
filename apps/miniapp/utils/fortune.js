const {request}=require('./request');
const dateOf=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);
// Timer and in-flight generation stay off setData; no writes or random client draws.
module.exports={
 stopFortune(){clearTimeout(this.fortuneTimer);this.fortuneEpoch=(this.fortuneEpoch||0)+1;this.fortunePending=false;},
 fortuneNow(){return Date.now()+(this.fortuneOffset||0);},
 markFortune(){const f=this.data.fortune;const old=!!f&&!!f.date&&(f.date!==dateOf(this.fortuneNow())||Date.parse(f.nextRefreshAt)<=this.fortuneNow());this.setData({fortuneStale:old||!!this.data.fortuneError});},
 resumeFortune(){this.stopFortune();this.markFortune();if(this.data.fortune)this.armFortune();},
 acceptFortune(f){if(this._uiDestroyed||this._uiVisible===false)return;if(!getApp().globalData.offline&&f.issuedAt)this.fortuneOffset=Date.parse(f.issuedAt)-Date.now();this.setData({fortune:f,fortuneError:false});this.markFortune();this.armFortune();},
 fortuneFailed(){if(this._uiDestroyed||this._uiVisible===false)return;this.setData({fortuneError:true});this.markFortune();this.armFortune(60000);},
 armFortune(retry){clearTimeout(this.fortuneTimer);if(this._uiDestroyed||this._uiVisible===false)return;const f=this.data.fortune;if(!f)return;const next=Date.parse(f.nextRefreshAt);let delay=retry||Math.max(100,Math.min(86400000,(Number.isFinite(next)?next-this.fortuneNow():60000)+50));if(getApp().globalData.offline)delay=Math.max(60000,delay);this.fortuneTimer=setTimeout(()=>this.refreshFortune(),delay);},
 async refreshFortune(){if(this.fortunePending||this._uiDestroyed||this._uiVisible===false)return;this.fortunePending=true;const epoch=this.fortuneEpoch;this.markFortune();try{const f=await request('/daily/fortune');if(epoch===this.fortuneEpoch)this.acceptFortune(f);}catch(e){if(epoch===this.fortuneEpoch)this.fortuneFailed();}finally{if(epoch===this.fortuneEpoch)this.fortunePending=false;}},
 fortuneCard(){const f=this.data.fortune;if(!f)return;if(this.data.fortuneError||this.data.fortuneStale){this.refreshFortune();return;}const ref=f.date&&f.version&&f.issuedAt?'&fortuneDate='+encodeURIComponent(f.date)+'&fortuneVersion='+encodeURIComponent(f.version)+'&fortuneAt='+encodeURIComponent(f.issuedAt):'';wx.navigateTo({url:'/pages/card/index?kind=fortune'+ref});}
};
