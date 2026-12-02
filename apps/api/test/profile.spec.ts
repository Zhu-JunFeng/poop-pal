import {profileAvatar,profileUpdate,avatarDto,profileComplete} from '../src/profile';
import {profileDto} from '../src/content-preflight';
describe('optional private profile avatar',()=>{
 const avatar='data:image/jpeg;base64,'+Buffer.from([255,216,255,224,1,2,255,217]).toString('base64');
 it('does not backfill or alter old profile when no avatar was supplied',()=>{
  expect(profileAvatar({theme:'dark'})).toBeNull();
  expect(profileUpdate({theme:'dark',avatar},{nickname:'原昵称'})).toEqual({nickname:'原昵称'});
 });
 it('preserves all existing preferences when saving avatar',()=>{
  expect(profileUpdate({visibility:'self',noteVisible:false},{avatar})).toEqual({settings:{visibility:'self',noteVisible:false,avatar}});
  expect(profileAvatar({avatar})).toBe(avatar);
 });
 it('rejects null, temporary paths, remote URLs, active content and oversized image',()=>{
  for(const value of [null,'wxfile://tmp/a.jpg','https://example.com/avatar.jpg','data:image/svg+xml;base64,PHN2Zz4=','data:image/jpeg;base64,'+'A'.repeat(25000)]) expect(profileDto.safeParse({avatar:value}).success).toBe(false);
  expect(avatarDto.safeParse('data:image/jpeg;base64,AAAA').success).toBe(false);
 });
 it('retains birthday null and omitted semantics',()=>{
  expect(profileDto.parse({nickname:'新昵称'})).toEqual({nickname:'新昵称'});
  expect(profileDto.parse({birthday:null})).toEqual({birthday:null});
 });
});

describe('profile completion compatibility',()=>{
 const avatar='data:image/jpeg;base64,'+Buffer.from([255,216,255,224,1,2,255,217]).toString('base64');
 test('complete legacy profile needs no backfill',()=>expect(profileComplete({nickname:'阿峰',settings:{avatar}})).toBe(true));
 test.each([null,{}, {avatar:'wxfile://tmp'}])('missing or invalid historical avatar is incomplete',settings=>expect(profileComplete({nickname:'阿峰',settings})).toBe(false));
 test('default nickname needs one completion; versioned confirmed name remains valid',()=>{expect(profileComplete({nickname:'匿名蹲友',settings:{avatar}})).toBe(false);expect(profileComplete({nickname:'匿名蹲友',settings:{avatar,profileVersion:1}})).toBe(true);});
});
