jest.mock('../src/config',()=>({config:{JWT_SECRET:'performance-test-secret-at-least-32-characters',APP_ENV:'local',WX_MOCK:'true'}}));
jest.mock('../src/batched-reads',()=>({hasBatchedRead:()=>true,batchedRead:jest.fn()}));
import {Api} from '../src/api';
import {batchedRead} from '../src/batched-reads';
import {User} from '@prisma/client';
import {EventEmitter} from 'node:events';
import {z} from 'zod';
const user={id:'11111111-1111-4111-8111-111111111111',tokenVersion:3,deletedAt:null,lastActiveAt:new Date()} as User;
const invalid=new z.ZodError([{code:'custom',path:['limit'],message:'invalid'}]);
afterEach(()=>jest.restoreAllMocks());
async function request(deleted=false,hits=1){
 const current=deleted?{...user,deletedAt:new Date()}:user;
 const db={user:{findUnique:jest.fn().mockResolvedValue(current),findUniqueOrThrow:jest.fn().mockResolvedValue(current)},now:async()=>new Date(),redis:{eval:jest.fn().mockResolvedValue(hits)},$transaction:async(work:(t:unknown)=>unknown)=>work(db)};
 const api=new Api(db as never,...Array(12).fill(undefined) as [never,never,never,never,never,never,never,never,never,never,never,never]);
 (batchedRead as jest.Mock).mockRejectedValue(invalid);
 jest.spyOn(api,'dispatch').mockRejectedValue(invalid);jest.spyOn(console,'log').mockImplementation(()=>{});
 const res=Object.assign(new EventEmitter(),{statusCode:200,destroyed:false,setHeader:jest.fn(),json:jest.fn(),status(code:number){this.statusCode=code;return this;}});
 const req={path:'/api/v1/records',originalUrl:'/api/v1/records?limit=bad',method:'GET',headers:{authorization:'Bearer '+api.tokens(user).token},query:{limit:'bad'},body:{},header:()=>undefined,ip:'127.0.0.1',aborted:false};
 await api.handle(req as never,res as never);return {db,res};
}
test('revoked accounts get 401 before invalid-query errors and do not consume rate quota',async()=>{
 const {db,res}=await request(true);expect(res.statusCode).toBe(401);expect(db.redis.eval).not.toHaveBeenCalled();
});
test('authorized invalid queries still consume rate quota before returning 400',async()=>{
 const {db,res}=await request();expect(res.statusCode).toBe(400);expect(db.redis.eval).toHaveBeenCalledTimes(1);
});
test('rate limit retains precedence over invalid query errors',async()=>{
 const {res}=await request(false,61);expect(res.statusCode).toBe(429);
});
