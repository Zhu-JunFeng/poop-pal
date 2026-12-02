const {preparePayment}=require('../../utils/payment');
const {page,request}=require('../../utils/page');
page({data:{paymentSandbox:false,paymentNotice:'',enabled:false,teams:[],teamIndex:0,items:[],orders:[],labels:{created:'待付款',delivered:'权益已到账',refunded:'已退款',paid_review:'支付结果待人工处理'}},async load(){
 this.setData({paymentNotice:this.paymentPlatformNotice()});
 const [catalog,orders,mine,me]=await Promise.all([request('/payments/catalog'),request('/payments/orders'),request('/teams/mine'),request('/me')]);
 this.setData({teams:(mine.palTeams||[mine.pal]).concat(mine.couple).filter(team=>team&&team.ownerId===me.user.id),enabled:catalog.enabled,items:catalog.items.map(product=>({...product,price:(product.priceFen/100).toFixed(2)})),orders:orders.items});
},methods:{
 team(event){this.setData({teamIndex:Number(event.detail.value)});},
 paymentPlatformNotice(){
  const info=wx.getDeviceInfo?wx.getDeviceInfo():(wx.getSystemInfoSync?wx.getSystemInfoSync():{});
  const platform=String(info.platform||'').toLowerCase();
  if(platform==='mac'||platform==='macos')return 'Mac 微信暂不支持当前支付方式。请用手机微信扫描体验版二维码；已有订单可在同一账号继续支付。苹果手机不支持本次沙箱付款。';
  if(platform==='ios'&&this.data.paymentSandbox)return '苹果手机不支持本次沙箱付款，可查看商品和订单。请使用支持沙箱支付的测试环境；正式付款需另行开通配置。';
  return '';
 },
 paymentAvailable(){const notice=this.paymentPlatformNotice();if(notice){wx.showModal({title:'当前设备无法支付',content:notice,showCancel:false,confirmText:'知道了'});return false;}if(!this.data.enabled)throw {message:'购买服务暂未开放'};if(!wx.requestVirtualPayment)throw {message:'当前微信版本暂不支持，请升级后再试'};return true;},
 async pay(order){
  try{await new Promise((resolve,reject)=>wx.requestVirtualPayment({...order.parameters,success:resolve,fail:reject}));}
  catch(error){
   // Keep the platform failure visible: payment launch failure is not a pending confirmation.
   const detail=String(error.errMsg||error.message||'微信未返回错误说明'),code=error.errCode;
   await this.reload().catch(()=>{});
   if(Number(code)===-2||detail.toLowerCase().includes('cancel'))throw {message:'已取消，可在订单中继续支付'};
   wx.showModal({title:'未能完成支付',content:(code!==undefined?'错误码：'+code+'\n':'')+detail+'\n可截图反馈；请勿重复创建订单，可继续支付原订单。',showCancel:false,confirmText:'知道了'});
   return;
  }
  const result=await request('/payments/orders/'+order.orderId+'/refresh','POST',{});await this.reload();
  wx.showToast({title:result.confirmed?'权益已到账':result.status==='paid_review'?'订单待人工处理':'支付确认中，请稍后查询',icon:'none'});
 },
 buy(event){this.act(async()=>{
  if(!this.paymentAvailable())return;const item=this.data.items.find(product=>product.id===event.currentTarget.dataset.id),team=this.data.teams[this.data.teamIndex];
  if(item.scope==='team'&&!team)throw {message:'需要先成为队长，并选择所属队伍'};
  await preparePayment(request);
  const pending=this.data.orders.find(order=>order.productId===item.id&&order.status==='created');
  if(pending&&item.scope!=='team'){const order=await request('/payments/orders/'+pending.id+'/resume','POST',{});await this.pay(order);return;}
  const order=await request('/payments/orders','POST',{productId:item.id,...(item.scope==='team'?{teamId:team.id}:{})});await this.pay(order);
 });},
 resume(event){this.act(async()=>{if(!this.paymentAvailable())return;await preparePayment(request);const order=await request('/payments/orders/'+event.currentTarget.dataset.id+'/resume','POST',{});await this.pay(order);});},
 restore(event){this.act(async()=>{const result=await request('/payments/orders/'+event.currentTarget.dataset.id+'/refresh','POST',{});await this.reload();wx.showToast({title:result.status==='refunded'?'已退款，权益已撤销':result.confirmed?'权益已到账':result.status==='paid_review'?'订单待人工处理':'暂未确认支付',icon:'none'});});}
}});
