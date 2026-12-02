// Existing string-signed tokens must remain valid with the pre-parsed server key.
jest.mock('../src/config',()=>({config:{JWT_SECRET:'performance-test-secret-at-least-32-characters',APP_ENV:'local',WX_MOCK:'true'}}));
import {Api} from '../src/api';
import jwt from 'jsonwebtoken';
import {config} from '../src/config';
import {User} from '@prisma/client';
const user={id:'11111111-1111-4111-8111-111111111111',tokenVersion:3,deletedAt:null} as User;
const lookup=jest.fn();
const api=new Api({user:{findUnique:lookup}} as never,...Array(12).fill(undefined) as [never,never,never,never,never,never,never,never,never,never,never,never]);
beforeEach(()=>lookup.mockReset().mockResolvedValue(user));
test('old access tokens and new refresh tokens remain compatible',async()=>{
 const old=jwt.sign({sub:user.id,v:3,kind:'access'},config.JWT_SECRET);
 expect(await api.auth(old)).toEqual(user);
 const tokens=api.tokens(user);
 expect(jwt.verify(tokens.token,config.JWT_SECRET)).toMatchObject({sub:user.id,v:3,kind:'access'});
 expect(await api.auth(tokens.refreshToken,'refresh')).toEqual(user);
 await expect(api.auth(tokens.refreshToken)).rejects.toMatchObject({status:401});
});
test('revocation, deletion, expiration and invalid signatures still reject access',async()=>{
 const token=api.tokens(user).token;
 lookup.mockResolvedValueOnce({...user,tokenVersion:4});await expect(api.auth(token)).rejects.toMatchObject({status:401});
 lookup.mockResolvedValueOnce({...user,deletedAt:new Date()});await expect(api.auth(token)).rejects.toMatchObject({status:401});
 await expect(api.auth(jwt.sign({sub:user.id,v:3,kind:'access'},config.JWT_SECRET,{expiresIn:-1}))).rejects.toMatchObject({status:401});
 await expect(api.auth(jwt.sign({sub:user.id,v:3,kind:'access'},'wrong-secret'))).rejects.toMatchObject({status:401});
});

test('expired refresh distinguishes valid expiry from revocation and deletion',async()=>{
 const token=jwt.sign({sub:user.id,v:3,kind:'refresh'},config.JWT_SECRET,{expiresIn:-1});
 await expect(api.auth(token,'refresh')).rejects.toMatchObject({code:2002});
 lookup.mockResolvedValueOnce({...user,tokenVersion:4});await expect(api.auth(token,'refresh')).rejects.toMatchObject({code:2001});
 lookup.mockResolvedValueOnce({...user,deletedAt:new Date()});await expect(api.auth(token,'refresh')).rejects.toMatchObject({code:2001});
});
