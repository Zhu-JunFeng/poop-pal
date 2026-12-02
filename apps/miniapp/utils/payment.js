// A fresh wx.login session is required for virtual-payment signatures, even when JWT is valid.
async function preparePayment(request){
 const login=await new Promise((resolve,reject)=>wx.login({timeout:10000,success:resolve,fail:reject}));
 if(!login.code)throw {message:'微信登录暂不可用，请稍后重试'};
 await request('/payments/session','POST',{code:login.code});
}
module.exports={preparePayment};
