const {page,request}=require('../../utils/page');
const {login,ensureSession}=require('../../utils/request');
const {readAvatar}=require('../../utils/profile');
page({data:{signedIn:false,restoring:true,nickname:'',avatar:'',avatarDraft:'',profileError:'',avatarBusy:false,keyboardHeight:0},
 async onShow(){if(!this.data.signedIn)await this.restore();},methods:{
 async restore(){this.setData({restoring:true,error:''});try{if(await ensureSession())this.showProfile(getApp().globalData.sessionUser);}catch(e){this.setData({error:e.message||'连接失败，请重试'});}finally{this.setData({restoring:false});}},
 async signIn(){return this.act(async()=>{this.setData({error:''});const result=await login();this.showProfile(result.user);});},
 showProfile(user){if(user.profileComplete){this.enter();return;}this.setData({signedIn:true,nickname:user.nickname==='匿名蹲友'?'':user.nickname,avatar:user.avatar||'',profileError:''});},
 nicknameInput(e){this.setData({nickname:e.detail.value,profileError:''});},
 keyboard(e){this.setData({keyboardHeight:Math.max(0,e.detail.height||0)});},
 async chooseAvatar(e){if(this.data.avatarBusy||this.data.busy||!e.detail.avatarUrl)return;this.setData({avatarBusy:true,profileError:''});try{const avatar=await readAvatar(e.detail.avatarUrl,this);this.setData({avatar,avatarDraft:avatar});}catch(e){this.setData({profileError:e.message});}finally{this.setData({avatarBusy:false});}},
 async save(){if(this.data.avatarBusy||this.data.busy)return;const nickname=this.data.nickname.trim();if(!this.data.avatar){this.setData({profileError:'先选一张头像吧'});return;}if(!nickname){this.setData({profileError:'写一个你喜欢的名字吧'});return;}this.setData({busy:true,profileError:''});try{const user=await request('/me/profile','PATCH',{nickname,...(this.data.avatarDraft?{avatar:this.data.avatarDraft}:{})});if(!user.profileComplete)throw Error('资料尚未完善，请检查头像和昵称');this.enter();}catch(e){this.setData({profileError:e.message||'保存失败，请重试'});}finally{this.setData({busy:false});}},
 enter(){if(!getApp().globalData.profileComplete)return;const pages=getCurrentPages();if(pages.length>1)wx.navigateBack();else wx.switchTab({url:'/pages/home/index'});},
 stop(){},
 privacy(){wx.openPrivacyContract({fail:()=>this.showUiDialog({title:'头像和昵称如何使用',content:'微信登录用于识别账号。头像和昵称由你主动选择、填写，用于个人资料、搭子和队伍展示。首次进入需要完善，可在设置中修改，注销时按删除流程处理。',showCancel:false})});}
}});
