const {page,request,date}=require('../../utils/page');
page({data:{detail:null},async load(){const detail=await request('/hall/teams/'+this.query.id);this.setData({detail,snapshotLabel:detail.updatedAt?date(detail.updatedAt):'尚无快照'});}});
