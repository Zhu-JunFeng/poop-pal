import { z } from 'zod';
// Small JPEG avatar only. Never fetch a client URL or persist a temporary wxfile path.
export const avatarDto = z.string().max(24023).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).refine(value => {
 const encoded=value.slice(23), bytes=Buffer.from(encoded,'base64');
 return bytes.length<=18000 && bytes.length>=4 && bytes.toString('base64')===encoded && bytes[0]===255 && bytes[1]===216 && bytes[2]===255 && bytes[bytes.length-2]===255 && bytes[bytes.length-1]===217;
}, '头像格式不正确或图片过大');
export function profileAvatar(settings: unknown): string | null {
 const value=(settings as {avatar?:unknown}|null)?.avatar;
 return typeof value==='string' && avatarDto.safeParse(value).success ? value : null;
}
export function profileUpdate(settings:unknown,data:{nickname?:string;birthday?:string|null;avatar?:string}):{nickname?:string;birthday?:string|null;settings?:{[key:string]:any}} {
 const {avatar,...fields}=data;
 return {...fields,...(avatar===undefined?{}:{settings:{...(settings as object),avatar}})};
}

// Legacy profiles are recognized without rewriting historical settings.
export function profileComplete(u:{settings:unknown;nickname:string}):boolean {
 const settings=u.settings as {profileVersion?:number}|null;
 return !!profileAvatar(u.settings)&&!!u.nickname.trim()&&(settings?.profileVersion===1||u.nickname.trim()!=='匿名蹲友');
}
