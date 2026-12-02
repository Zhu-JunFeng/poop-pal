import {chatDto} from './team-chat';
import {z} from 'zod';
import {avatarDto} from './profile';
import {recordDto,teamDto} from './validation';
import {Wechat} from './wechat';

export const profileDto=z.object({avatar:avatarDto.optional(),nickname:z.string().trim().min(1).max(12).optional(),birthday:z.string().regex(/^\d{2}-\d{2}$/).refine(value=>{const date=new Date('2000-'+value+'T00:00:00Z');return !isNaN(+date)&&date.toISOString().slice(5,10)===value;}).nullable().optional()}).strict();
export const reactionDto=z.union([z.object({sticker:z.number().int().min(1).max(19)}).strict(),z.object({text:z.string().trim().min(1).max(40)}).strict()]);
export const teamPatchDto=z.object({name:z.string().trim().min(2).max(12).optional(),requireApproval:z.boolean().optional()}).strict();

export async function reviewContent(wechat:Wechat,method:string,path:string,body:unknown,openid:string){
 let text:string|undefined;
 if(method==='POST'&&['/records','/records/backfill'].includes(path))text=recordDto.parse(body).note||undefined;
 else if(method==='PATCH'&&path==='/me/profile')text=profileDto.parse(body).nickname;
 else if(method==='POST'&&/^\/records\/[^/]+\/reactions$/.test(path)){const reaction=reactionDto.parse(body);if('text' in reaction)text=reaction.text;}
 else if(method==='POST'&&path==='/teams')text=teamDto.parse(body).name;
 else if(method==='PATCH'&&/^\/teams\/[^/]+$/.test(path))text=teamPatchDto.parse(body).name;
 if(method==='POST'&&(/^\/teams\/[^/]+\/messages$/.test(path)||/^\/direct-chats\/[^/]+\/messages$/.test(path)))text=chatDto.parse(body).text;
 if(text)await wechat.check(text,openid);
}
