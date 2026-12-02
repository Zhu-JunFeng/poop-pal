import {memberRecordSummaries} from '../src/member-record-summary';
import {Prisma,User} from '@prisma/client';
const {memberSummary}=require('../../miniapp/utils/member-summary');
const users=[{id:'owner',settings:{visibility:'self'}},{id:'public',settings:{}},{id:'hidden',settings:{visibility:'self'}},{id:'empty',settings:{}}] as User[];
test('count all normal records, use maximum time, exclude hidden members and respect 04:00',async()=>{
 const groupBy=jest.fn().mockResolvedValue([{userId:'public',_count:{_all:4},_max:{ts:new Date('2026-11-14T15:59:00Z')}}]);
 const tx={record:{groupBy}} as unknown as Prisma.TransactionClient;
 const before=await memberRecordSummaries(tx,users,'owner',new Date('2026-11-14T19:59:00Z'));
 expect(groupBy.mock.calls[0][0]).toEqual({by:['userId'],where:{userId:{in:['owner','public','empty']},dayKey:'2026-11-14',isBackfill:false},_count:{_all:true},_max:{ts:true}});
 expect(before.get('public')?.todayCount).toBe(4);
 expect(before.get('hidden')).toEqual({todayCount:null,latestRecordAt:null});
 expect(before.get('owner')).toEqual({todayCount:0,latestRecordAt:null});
 await memberRecordSummaries(tx,users,'owner',new Date('2026-11-14T20:00:00Z'));
 expect(groupBy.mock.calls[1][0].where.dayKey).toBe('2026-11-15');
});
test('format count, latest Shanghai time, midnight, privacy and older server',()=>{
 const now=Date.parse('2026-11-14T17:00:00Z');
 expect(memberSummary({todayCount:4,latestRecordAt:'2026-11-14T16:39:00Z'},now)).toEqual({countLabel:'今日 💩 4 次',latestLabel:'最近一次 00:39'});
 expect(memberSummary({todayCount:1,latestRecordAt:'2026-11-14T15:59:00Z'},now).latestLabel).toBe('最近一次 昨日 23:59');
 expect(memberSummary({todayCount:0},now).latestLabel).toBe('今天还没留下记号');
 expect(memberSummary({todayCount:1,latestRecordAt:'bad'},now).latestLabel).toBe('最近时间暂不可用');
 expect(memberSummary({todayRecorded:null,todayCount:null},now).countLabel).toBe('动态仅自己可见');
 expect(memberSummary({},now).countLabel).toBe('记录统计暂不可用');
});
