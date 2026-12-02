import {peerBaselines} from '../src/risk-baseline';

test('fewer than twenty peers remains unknown',()=>{
 expect(peerBaselines(Array.from({length:20},(_,index)=>({teamId:String(index),score:10})))).toEqual(new Map());
});
test('each candidate is excluded and duplicate scores retain their weight',()=>{
 const rows=Array.from({length:21},(_,index)=>({teamId:String(index),score:index===20?100:10}));
 const baselines=peerBaselines(rows);
 expect(baselines.get('20')).toEqual({p99:10,peerCount:20});
 expect(baselines.get('0')).toEqual({p99:100,peerCount:20});
});
test('optimized percentile matches direct per-candidate calculation across boundaries',()=>{
 for(const size of [21,22,99,100,101,102,201,1000]){
  const rows=Array.from({length:size},(_,index)=>({teamId:String(index),score:((index*73)%101)/10}));
  const result=peerBaselines(rows);
  for(const row of rows){
   const peers=rows.filter(other=>other.teamId!==row.teamId).map(other=>other.score).sort((left,right)=>left-right);
   expect(result.get(row.teamId)).toEqual({p99:peers[Math.ceil(peers.length*.99)-1],peerCount:peers.length});
  }
 }
});
