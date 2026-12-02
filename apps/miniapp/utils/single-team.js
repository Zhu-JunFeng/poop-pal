const {request}=require('./request');
async function guard(){const r=await request('/teams/mine');if((r.palTeams&&r.palTeams.length)||r.pal||r.couple){wx.showToast({title:'你已经有一个小队啦',icon:'none'});wx.switchTab({url:'/pages/team/index'});return false;}return true;}module.exports={guard};
