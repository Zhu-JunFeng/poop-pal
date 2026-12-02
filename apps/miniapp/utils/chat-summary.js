function chatSummary(items,teamId){const summary=(items||[]).find(x=>x.teamId===teamId)?.summary;return summary?(summary==='[贴纸]'?'最近消息：一张贴纸':'最近消息：'+summary):'';}
module.exports={chatSummary};
