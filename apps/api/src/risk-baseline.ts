export function peerBaselines(rows:Array<{teamId:string;score:number}>){
 const sorted=[...rows].sort((left,right)=>left.score-right.score||left.teamId.localeCompare(right.teamId));
 const peerCount=sorted.length-1,result=new Map<string,{p99:number;peerCount:number}>();
 if(peerCount<20)return result;
 const percentileIndex=Math.ceil(peerCount*.99)-1;
 sorted.forEach((row,index)=>{
  const sourceIndex=index<=percentileIndex?percentileIndex+1:percentileIndex;
  result.set(row.teamId,{p99:sorted[sourceIndex].score,peerCount});
 });
 return result;
}
