const {request}=require('./request');
// Preferences stay scoped to each conversation; moving the controls never resets them.
async function loadChatReminders(templates){
 const optional=async path=>{try{return await request(path);}catch(e){if(e.status===404)return {items:[]};throw e;}};
 const [group,direct]=await Promise.all([optional('/me/team-chat/unread'),optional('/me/direct-chat/unread')]);
 return [...group.items.map((x,i)=>({key:'team:'+x.teamId,label:group.items.length===1?'队伍群聊':'队伍群聊 '+(i+1),template:'team_chat',path:'/teams/'+x.teamId+'/messages/prefs',enabled:x.notify===true})),...direct.items.map(x=>({key:'direct:'+x.chatId,label:'与 '+(x.nickname||'队友')+' 的私聊',template:'direct_chat',path:'/direct-chats/'+x.chatId+'/prefs',enabled:x.notify===true}))].map(x=>({...x,available:templates.some(t=>t.key===x.template)}));
}
async function enableChatReminder(item,templates){
 const t=templates.find(t=>t.key===item.template);if(!t)throw {message:'微信提醒待配置'};
 const result=await new Promise((resolve,reject)=>wx.requestSubscribeMessage({tmplIds:[t.id],success:resolve,fail:()=>reject({message:'未完成微信授权，请重试'})}));
 if(result[t.id]!=='accept')return false;
 await request('/notify/grant','POST',{template:item.template});
 await request(item.path,'PUT',{enabled:true});return true;
}
async function disableChatReminder(item){await request(item.path,'PUT',{enabled:false});}
module.exports={loadChatReminders,enableChatReminder,disableChatReminder};
