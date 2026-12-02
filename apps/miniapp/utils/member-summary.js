// A missing field means an older server, never a fabricated zero count.
function memberSummary(member, now = Date.now()) {
    if (member.todayRecorded === null) return {countLabel:'动态仅自己可见',latestLabel:''};
    if (!Number.isInteger(member.todayCount)) return {countLabel:'记录统计暂不可用',latestLabel:''};
    let latestLabel=member.todayCount>0?'最近时间暂不可用':'今天还没留下记号';
    if (member.latestRecordAt) {
        const time=new Date(new Date(member.latestRecordAt).getTime()+8*3600000);
        const today=new Date(now+8*3600000);
        if (!Number.isNaN(time.getTime())) latestLabel='最近一次 '+(time.toISOString().slice(0,10)===today.toISOString().slice(0,10)?'':'昨日 ')+time.toISOString().slice(11,16);
    } else if(member.todayCount>0) latestLabel='最近时间暂不可用';
    return {countLabel:'今日 💩 '+member.todayCount+' 次',latestLabel};
}
module.exports={memberSummary};
