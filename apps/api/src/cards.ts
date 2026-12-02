import {fortuneForCard} from './fortune';
import {config} from './config';
import {Prisma,User} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Couples} from './couples';
import {Social} from './social';
import {Teams} from './teams';
import {Growth} from './growth';
import {PersonalReports} from './personal-reports';
import {appearance} from './rewards';
import {ensure,notFound} from './errors';
import {uuid} from './validation';
import {content,dayKeyOf,visibleStreak,tierOf} from './domain';
const json=(value:unknown)=>JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
export class Cards {
 constructor(private couples:Couples,private social:Social,private teams:Teams,private growth:Growth){}
 async create(tx:Prisma.TransactionClient,u:User,b:unknown,now:Date){
 const day=dayKeyOf(now);
            const data = z.object({ kind: z.enum(['record', 'team', 'report', 'persona', 'buddy', 'fortune', 'achievement', 'tier', 'champion', 'couple', 'personal']), id: z.string().optional(), fortuneDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), fortuneVersion:z.string().max(64).optional(), fortuneAt:z.string().datetime({offset:true}).optional(), version: z.literal('persona-12-v1').optional(), month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }).strict().parse(b);
            ensure(data.kind==='fortune'||[data.fortuneDate,data.fortuneVersion,data.fortuneAt].every(v=>v===undefined),'吉签参数仅用于吉签卡');
            if (data.kind === 'couple') {const album=await this.couples.album(tx,uuid.parse(data.id),u,data.month?{month:data.month}:{},now);ensure(album.available,album.reason||'纪念册暂不可用');const scene=randomUUID().replace(/-/g,'');await tx.share.create({data:{scene,userId:u.id,kind:'test',payload:{}}});return {kind:'couple',payload:{title:'刚好，我们同频',text:`${album.month} 留下 ${album.days.length} 天共同日常，其中 ${album.syncCount} 天同频。`,caption:'只是一份日常纪念，不额外增加竞技分'},scene};}
            if (data.kind === 'buddy') {
                const invitation = await this.social.invite(tx, u, {}, now);
                return { kind: 'buddy', payload: { title: '一起当搭子吧', text: `${u.nickname} 给你留了一个位置。接受后才建立关系。`, caption: `有效至 ${new Date(Date.parse(invitation.expiresAt)+8*3600000).toISOString().slice(0,16).replace('T',' ')}（北京时间）` }, scene: invitation.scene };
            }
            let payload: unknown;
            let publicPayload: unknown = {};
            if (data.kind === 'fortune') {
                const f = fortuneForCard(u.id, now, config.FORTUNE_V1_ACTIVATE_AT, data);
                payload = { title: f.name==='签'?'今日吉便':`今日吉便 · ${f.name}`, text:f.text, caption:`${f.date} · 娱乐小签`, fortuneId:f.id, fortuneVersion:f.version, fortuneDate:f.date };
            } else if (data.kind === 'achievement') {
                const medal = await tx.userAchievement.findUnique({ where: { userId_code: { userId: u.id, code: z.string().regex(/^[A-G][0-9]{2}$/).parse(data.id) } }, include: { achievement: true } });
                ensure(medal?.unlockedAt, '先获得这枚勋章，再来留念吧');
                payload = { title: medal.achievement.name, text: '普通的小日子，也值得一枚勋章。', caption: `获得于 ${medal.unlockedAt!.toISOString().slice(0,10)}` };
            } else if (data.kind === 'tier') {
                const tier = tierOf('personal', u.power);
                ensure(tier.code > 0, '再记些日常，晋级后就能留念啦');
                payload = { title: tier.name, text: '新的段位，稳稳到达。', caption: `当前个人战力 ${u.power} · ${day}` };
            } else if (data.kind === 'champion') {
                const team = await this.teams.access(tx, uuid.parse(data.id), u.id);
                const winner = await tx.teamWeekly.findFirst({ where: { teamId: team.id, rank: 1, settled: true, points: { gt: 0 } }, orderBy: { weekKey: 'desc' } });
                ensure(winner, '还没有已结算的冠军成绩');
                payload = { title: '本分区周冠军', text: `${team.name} · ${winner.weekKey} 开始的竞赛周，已结算 ${Number(winner.points)} 分。`, crestSeed: team.crestSeed, caption: '依据已结算成绩，不代表实时榜单' };
            } else if (data.kind === 'record') {
                const r = await tx.record.findFirst({ where: { id: data.id ? uuid.parse(data.id) : undefined, userId: u.id }, orderBy: { ts: 'desc' } });
                if (!r)
                    throw notFound();
                payload = { title: '今天的作品', text: r.review, shape: r.shape, shapeVariant: r.shapeVariant, stats: [visibleStreak(u, now), u.power, await tx.record.count({ where: { userId: u.id } })] };
            }
            else if(data.kind==='personal'){const report=await new PersonalReports().get(tx,u,uuid.parse(data.id),now);payload={title:(report.payload as {title:string}).title,report:report.payload};}
            else if (data.kind === 'team' || data.kind === 'report') {
                const team = await this.teams.access(tx, uuid.parse(data.id), u.id);
                if (data.kind === 'team') {
                    payload = { title: team.name, text: '我们队，今天也在。', crestSeed: team.crestSeed, stats: [Number(team.seasonPoints)] };
                    publicPayload = { code: team.code };
                }
                else {
                    const report = await this.growth.report(tx, team.id, now);
                    ensure(report, '周日20点后再来看看');
                    payload = { title: '本周战报', text: JSON.stringify(report), report };
                }
            }
            else {
                const r = data.version ? await tx.personaVersion.findUnique({ where: { userId_version: { userId: u.id, version: data.version } } }) : await tx.testResult.findUnique({ where: { userId: u.id } });
                if (!r)
                    throw notFound();
                payload = { title: (r.result as {
                        typeName: string;
                    }).typeName, text: (r.result as {
                        tagline: string;
                    }).tagline, result: r.result };
            }
            const scene = randomUUID().replace(/-/g, '');
            await tx.share.create({ data: { scene, userId: u.id, kind: data.kind === 'team' ? 'team' : 'test', payload: json(publicPayload) } });
            return { kind: data.kind, payload, scene, appearance:await appearance(tx,u.id,now) };
    }
}
