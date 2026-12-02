const {chatSummary}=require('./chat-summary');
const {request,ensureSession}=require('./request');let timer,running=false,inflight=false,last=null,delay=15000;
async function poll(){if(!running||inflight)return;inflight=true;try{
 if(!await ensureSession()||!getApp().globalData.profileComplete)return;
 const r=await request('/me/team-chat/unread');
 // A legacy server may not have private chat yet. Do not expose its entry point.
 let dm={available:false,total:0,items:[]};try{dm=await request('/me/direct-chat/unread');}catch(e){if(e.status!==404)throw e;}
 if(!running)return;const total=r.total+dm.total,pages=getCurrentPages(),p=pages[pages.length-1];
 if(p){if(p.getTabBar&&p.getTabBar())p.getTabBar().setData({chatUnread:total});
 if(p.route==='pages/team/index')p.setData({chatUnread:r.total,chatReady:true,chatSummary:chatSummary(r.items,p.data.activeId),directReady:dm.available===true,directUnread:Object.fromEntries(dm.items.filter(x=>x.teamId===p.data.activeId).map(x=>[x.userId,x.count]))});
 if(last!==null&&total>last&&!['pages/team-chat/index','pages/direct-chat/index'].includes(p.route))wx.showToast({title:'队友发来新消息',icon:'none'});}
 getApp().globalData.chatUnread=total;last=total;delay=15000;
 }catch{delay=Math.min(30000,delay*2);}finally{inflight=false;if(running)timer=setTimeout(poll,delay);}}
module.exports={start(){running=true;clearTimeout(timer);poll();},stop(){running=false;clearTimeout(timer);}};
