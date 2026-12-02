import {refreshPaymentSession} from './payment-adapter';
import {DirectChat} from './direct-chat';
import {dailyFortune} from './fortune';
import {TeamChat} from './team-chat';
import {RequestGate,RequestCancelled} from './request-gate';
import {hasBatchedRead,batchedRead} from './batched-reads';
import {reviewContent,profileDto,reactionDto,teamPatchDto} from './content-preflight';
import {RequestTiming} from './request-timing';
import {Cards} from './cards';
import {metrics,operationalHealth,logPath} from './monitoring';
import {track,joinScene} from './sharing';
import {lockRecord} from './record-lock';
import {independentRead,hallRead} from './read-routes';
import { All, Controller, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma, User, Team } from '@prisma/client';
import { randomUUID, createHash, createSecretKey } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { Payments } from './payments';
import { PaymentAdapter,paymentConfig } from './payment-adapter';
import { PaymentFlow } from './payment-flow';
import { membership } from './membership';
import { PersonalReports } from './personal-reports';
import { Collection } from './collection';
import { Predictions } from './predictions';
import { inventory, equip, redeem, appearance, reward } from './rewards';
import { captureSignal } from './risk';
import { Moderation } from './moderation';
import { Couples } from './couples';
import { Hall } from './hall';
import { Competitions } from './competitions';
import { TeamOperations } from './team-operations';
import { Social } from './social';
import { Exports } from './exports';
import { Notify } from './notify';
import { Db } from './db';
import { Wechat } from './wechat';
import { Growth } from './growth';
import { Teams, HallReadState } from './teams';
import { Records } from './records';
import { config } from './config';
import { BizError, ensure, notFound } from './errors';
import { settingsDto, teamDto, codeDto, uuid, recordDto } from './validation';
import { content, dayKeyOf, dayStart, addDays, visibleStreak, rescueAvailable, tierOf, persona, personaV2, personaV2Content, weekKeyOf } from './domain';
type Tx = Prisma.TransactionClient;
import {profileAvatar,profileUpdate,profileComplete} from './profile';
const safeUser = (u: User) => ({ id: u.id, profileComplete:profileComplete(u), avatar: profileAvatar(u.settings), nickname: u.nickname, inviteCode: u.inviteCode, personaCode: u.personaCode, birthday: u.birthday });
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
@Controller()
export class Api {
    private readonly admission=new RequestGate(8);
    private readonly jwtKey=createSecretKey(Buffer.from(config.JWT_SECRET));
    constructor(private db: Db, private wx: Wechat, private growth: Growth, private teams: Teams, private records: Records, private notify: Notify, private exports: Exports, private social: Social, private teamOperations: TeamOperations, private competitions: Competitions, private hall: Hall, private couples: Couples, private moderation: Moderation) { }
    tokens(u: User) { const data = { sub: u.id, v: u.tokenVersion }; return { token: jwt.sign({ ...data, kind: 'access' }, this.jwtKey, { expiresIn: '7d' }), refreshToken: jwt.sign({ ...data, kind: 'refresh' }, this.jwtKey, { expiresIn: '30d' }) }; }
    claims(token: string, kind = 'access') { let claims; try {
        claims = jwt.verify(token, this.jwtKey) as {
            sub: string;
            v: number;
            kind: string;
        };
    }
    catch (e) {
        throw new BizError(401, e instanceof jwt.TokenExpiredError ? 2002 : 2001, '登录已过期');
    } if(claims.kind!==kind)throw new BizError(401,2001,'请重新登录');return claims; }
    async auth(token:string,kind='access') {
        let claims;
        try { claims=this.claims(token,kind); } catch(e) {
            // Expiry must not conceal a revoked/deleted refresh session.
            if(kind==='refresh'&&e instanceof BizError&&e.code===2002){
                const expired=jwt.verify(token,this.jwtKey,{ignoreExpiration:true}) as {sub:string;v:number;kind:string};
                const u=await this.db.user.findUnique({where:{id:expired.sub}});
                if(expired.kind!=='refresh'||!u||u.deletedAt||u.tokenVersion!==expired.v)throw new BizError(401,2001,'请重新登录');
            }
            throw e;
        }
        const u=await this.db.user.findUnique({where:{id:claims.sub}});
        if(!u||u.deletedAt||u.tokenVersion!==claims.v)throw new BizError(401,2001,'请重新登录');
        return u;
    }
    @All('*')
    async handle(
    @Req()
    req: Request, 
    @Res()
    res: Response) {
        const requestId = randomUUID(), start = Date.now();
        const timing=new RequestTiming();
        res.setHeader('X-Request-Id', requestId);
        let release:(()=>void)|undefined;
        const disconnected=new AbortController(),onClose=()=>disconnected.abort();
        res.once('close',onClose);
        if(res.destroyed||req.aborted)disconnected.abort();
        try {
            timing.mark('admission');
            if(req.path!=='/health')release=await this.admission.enter(disconnected.signal);
            if(disconnected.signal.aborted)throw new RequestCancelled();
            timing.mark('routing');
            const path = req.path.replace(/^\/api\/v1/, '').replace(/\/$/, '') || '/';
            const method = req.method;
            if (path === '/health') {
                await this.db.$queryRaw `SELECT 1`;
                await this.db.redis.ping();
                return res.json({ code: 0, message: 'ok', data: { db: 'ok', redis: 'ok', env: config.APP_ENV }, requestId });
            }
            if(path==='/payments/webhook'&&req.path.startsWith('/api/v1/')){const flow=new PaymentFlow(this.db,this.wx);return res.type('text/plain').send(method==='GET'?flow.challenge(req.query):await flow.push(req.query,req.body,new Date()));}
            if (!req.path.startsWith('/api/v1/'))
                throw notFound();
            const sceneEvent=path.match(/^\/scene\/([a-zA-Z0-9_-]{1,32})\/events$/);
            const publicRoute = (method==='POST'&&!!sceneEvent)||(method === 'POST' && ['/auth/login', '/auth/refresh'].includes(path)) || (method === 'GET' && (path.startsWith('/scene/') || path.startsWith('/exports/')));
            timing.mark('auth');
            const token=(req.headers.authorization||'').replace(/^Bearer /,'');
            let u:User|null,now:Date,readValue:unknown;
            const hallState:HallReadState={};
            let earlyRead=!publicRoute&&hasBatchedRead(method,path);
            if(earlyRead){
                const claims=this.claims(token);now=await this.db.now();
                const state:{user?:User;hall?:HallReadState}={hall:hallState};
                timing.mark('authorizedRead');
                try{
                    readValue=await batchedRead(this.db,path,req.query,{id:claims.sub,tokenVersion:claims.v} as User,now,state);
                    u=state.user!;
                }catch(error){
                    // Invalid parameters/resources keep the original auth -> rate limit -> error order.
                    if(!(error instanceof z.ZodError)&&!(error instanceof BizError&&error.status>=400&&error.status<500&&error.status!==401))throw error;
                    earlyRead=false;u=await this.auth(token);
                }
            }else{u=publicRoute?null:await this.auth(token);now=await this.db.now();}
            timing.mark('preflight');
            const chatRead=method==='PUT'&&(/^\/teams\/[^/]+\/messages\/read$/.test(path)||/^\/direct-chats\/[^/]+\/read$/.test(path));
            const bucket = `limit:${u?.id || req.ip}:${chatRead?'chat-read':method === 'GET' ? 'r' : 'w'}:${Math.floor(Date.now() / 60000)}`;
            const hits=Number(await this.db.redis.eval("local n=redis.call('incr',KEYS[1]); if n==1 then redis.call('expire',KEYS[1],65) end; return n",1,bucket));
            if (hits > (chatRead?120:method === 'GET' ? 60 : 20))
                throw new BizError(429, 3003, '稍后再试');
            if(sceneEvent&&method==='POST'){const body=z.object({action:z.enum(['open','test_done'])}).strict().parse(req.body),key=z.string().regex(/^[\w-]{8,100}$/).parse(req.header('Idempotency-Key'));const value=await this.db.$transaction(tx=>track(tx,sceneEvent[1],body.action,key));return res.json({code:0,message:'ok',data:value,requestId});}
            if (method === 'GET' && path.startsWith('/exports/')) {
                const file = await this.db.$transaction(async tx => {
                    // Serialize revocation with account/history deletion.
                    await tx.$executeRaw `SELECT pg_advisory_xact_lock(734822)`;
                    return this.exports.download(tx, path.slice(9), req.query.token, now);
                });
                res.setHeader('Cache-Control', 'private, no-store');
                res.setHeader('X-Content-Type-Options', 'nosniff');
                res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
                return res.type(file.format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8').send(file.body);
            }
            if(path==='/payments/session'&&method==='POST'){
                new PaymentAdapter(this.db,this.wx).ready();
                const data=await refreshPaymentSession(this.wx,u!.openid,req.body);
                return res.json({code:0,message:'ok',data,requestId});
            }
            const opsPay=path.match(/^\/ops\/orders\/([^/]+)\/(refresh|refund)$/);
            if(opsPay&&method==='POST'){ensure(!!req.header('Idempotency-Key'),'缺少请求标识');const role=await this.db.operator.findUnique({where:{userId:u!.id}});ensure(role?.role==='admin','仅管理员可操作订单');const id=uuid.parse(opsPay[1]),flow=new PaymentFlow(this.db,this.wx);let result;if(opsPay[2]==='refund')result=await flow.refund(u!.id,id,req.body,now);else{const order=await this.db.order.findUniqueOrThrow({where:{id}});result=await flow.refresh(order.userId,id,now);await this.db.auditLog.create({data:{actor:u!.id,action:'payment.reconcile',targetId:id,detail:{status:result.status},createdAt:now}});}return res.json({code:0,message:'ok',data:result,requestId});}
            const payRefresh=path.match(/^\/payments\/orders\/([^/]+)\/refresh$/);
            if(payRefresh&&method==='POST'){ensure(!!req.header('Idempotency-Key'),'缺少请求标识');const result=await new PaymentFlow(this.db,this.wx).refresh(u!.id,uuid.parse(payRefresh[1]),now);return res.json({code:0,message:'ok',data:result,requestId});}
            let data: unknown;
            if (path === '/auth/login' && method === 'POST') {
                const b = z.object({ code: z.string().min(1).max(200), installId:z.string().min(8).max(100).optional() }).strict().parse(req.body);
                const openid = await this.wx.login(b.code);
                data = await this.db.$transaction(async (tx) => { await tx.$executeRaw `SELECT pg_advisory_xact_lock(734822)`; let user = await tx.user.findUnique({ where: { openid } }); const isNew = !user; if (user?.deletedAt)
                    throw new BizError(401, 2001, '账号已注销'); if (!user)
                    user = await tx.user.create({ data: { openid, lastActiveAt: now, inviteCode: await this.teams.code(tx) } }); await tx.user.update({where:{id:user.id},data:{lastActiveAt:now}}); await captureSignal(tx,user.id,now,req.ip,b.installId); return { ...this.tokens(user), isNew, user: safeUser(user) }; }, { timeout: 15000 });
            }
            else if (path === '/auth/refresh' && method === 'POST') {
                const b = z.object({ refreshToken: z.string() }).strict().parse(req.body);
                data = this.tokens(await this.auth(b.refreshToken, 'refresh'));
            }
            else if (publicRoute) {
                const scene = path.slice(7);
                z.string().max(32).parse(scene);
                const s = await this.db.share.findUnique({ where: { scene } });
                if (!s)
                    throw notFound();
                if (s.kind === 'buddy') {
                    const preview = await this.social.preview(this.db, scene, now);
                    data = { kind: 'buddy', payload: { nickname: preview.user.nickname, expiresAt: preview.expiresAt } };
                } else data = { kind: s.kind, payload: s.payload };
            }
            else {
                const user = u!;
                const mutable = method !== 'GET';
                const key = req.header('Idempotency-Key');
                if (mutable && !key)
                    throw new BizError(400, 1001, '缺少请求标识');
                if (key && !/^[\w-]{8,100}$/.test(key))
                    throw new BizError(400, 1001, '请求标识无效');
                const fingerprint = createHash('sha256').update(method + req.originalUrl + JSON.stringify(req.body || {})).digest('hex');
                const fullKey = `${user.id}:${key}`;
                // Pure reads use a consistent snapshot and do not queue behind settlement writes.
                const readOnly=independentRead(method,path);
                const recordWrite=method==='POST'&&['/records','/records/backfill'].includes(path);
                await reviewContent(this.wx,method,path,req.body||{},user.openid);
                if(hallRead(method,path)&&path!=='/hall/overview')await this.teams.prepareHall(user.id,now);
                timing.mark('connection');
                data = earlyRead?readValue:await this.db.$transaction(async (tx) => {
                    timing.mark('lock');
                    let lockedUser:User|undefined;
                    const recordState:{teams?:Team[]}={};
                    if(recordWrite)lockedUser=await lockRecord(tx,user.id,recordState);else if(!readOnly)await tx.$executeRaw `SELECT pg_advisory_xact_lock(734822)`;
                    timing.mark('business');
                    const current = lockedUser||await tx.user.findUniqueOrThrow({ where: { id: user.id } });
                    if (current.deletedAt || current.tokenVersion !== user.tokenVersion)
                        throw new BizError(401, 2001, '登录已过期');
                    if (!readOnly&&(!current.lastActiveAt || +now-+current.lastActiveAt>=60000)) await tx.user.update({where:{id:current.id},data:{lastActiveAt:now}});
                    const directOpen=/^\/teams\/[^/]+\/direct-chats$/.test(path);
                    const directRoute=path.match(/^\/direct-chats\/([^/]+)\/(messages|read|prefs)$/);
                    if(directRoute)await new DirectChat().access(tx,current.id,uuid.parse(directRoute[1]));
                    const chatMembership=directRoute||path.match(/^\/teams\/([^/]+)\/messages(?:\/(read|prefs))?$/);
                    if(chatMembership&&!directRoute)await new TeamChat().member(tx,current.id,chatMembership[1]);
                    if (mutable && !chatMembership && !directOpen) {
                        const cached = await tx.idempotency.findUnique({ where: { key: fullKey } });
                        if (cached && cached.expiresAt > now) {
                            ensure(cached.fingerprint === fingerprint, '同一请求标识不能用于不同内容');
                            return cached.response;
                        }
                    }
                    const value = await this.dispatch(tx, method, path, req.body || {}, req.query, current, now,true,hallState,recordState.teams);
                    if (mutable && !chatMembership && !directOpen && path !== '/me/account' && path !== '/me/records') {
                        await tx.idempotency.upsert({ where: { key: fullKey }, create: { key: fullKey, userId: user.id, fingerprint, response: json(value), expiresAt: new Date(+now + 86400000) }, update: { fingerprint, response: json(value), expiresAt: new Date(+now + 86400000) } });
                    }
                    timing.mark('commit');
                    return value;
                }, { timeout: 20000, maxWait: 20000, isolationLevel:readOnly?'RepeatableRead':'ReadCommitted' });
                timing.mark('postflight');
                if(path==='/cards'&&method==='POST'){
                    const card=data as {scene:string;code?:unknown};
                    data={...card,code:await this.wx.acode(card.scene)};
                }
                if(hallState.refresh&&await this.teams.refreshHall(hallState.refresh,now)){
                    // The cold refresher reads again with fresh authorization; no private data is cached.
                    data=await this.db.$transaction(async tx=>{
                        const current=await tx.user.findUniqueOrThrow({where:{id:user.id}});
                        if(current.deletedAt||current.tokenVersion!==user.tokenVersion)throw new BizError(401,2001,'登录已过期');
                        return this.teams.hall(tx,user.id,now,hallState);
                    },{isolationLevel:'RepeatableRead'});
                }
                if(readOnly&&(!user.lastActiveAt||+now-+user.lastActiveAt>=60000))await this.db.$executeRaw`UPDATE "user" SET last_active_at=${now} WHERE id=${user.id}::uuid AND deleted_at IS NULL AND (last_active_at IS NULL OR last_active_at<=${new Date(+now-60000)})`;
                if (path.startsWith('/hall')) {
                    const online=this.db.redis.multi().zadd('online:global', +now, user.id).zremrangebyscore('online:global', '-inf', +now - 300000);
                    const shards=hallState.shards??(await this.teams.active(this.db,user.id)).flatMap(t=>t.shardId?[t.shardId]:[]);
                    for(const shard of shards)online.zadd(`online:${shard}`, +now, user.id).zremrangebyscore(`online:${shard}`, '-inf', +now - 300000);
                    await online.exec();
                }
            }
            return res.json({ code: 0, message: 'ok', data, requestId });
        }
        catch (error) {
            if(error instanceof RequestCancelled){res.statusCode=499;return;}
            let e = error instanceof BizError ? error : new BizError(500, 5000, '服务暂时不可用');
            if (error instanceof z.ZodError)
                e = new BizError(400, 1001, '请检查填写内容');
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
                e = new BizError(409, 3002, '内容已存在');
            if (e.status === 500)
                console.error(JSON.stringify({ requestId, error: error instanceof Error ? error.name : 'unknown', action: 'request.failed',path:logPath(req.path),...timing.failure(error),stages:timing.ms }));
            return res.status(e.status).json({ code: e.code, message: e.message, data: e.subCode ? { subCode: e.subCode } : null, requestId });
        }
        finally {
            res.off('close',onClose);
            release?.();
            timing.mark('done');
            metrics.observe('api',Date.now()-start,res.statusCode>=500);
            console.log(JSON.stringify({ requestId, method: req.method, path: logPath(req.path), status: res.statusCode, cost: Date.now() - start,...(process.env.PERFORMANCE_DIAGNOSTICS==='true'?{stages:timing.ms}:{}) }));
        }
    }
    async dispatch(tx: Tx, method: string, path: string, b: Record<string, unknown>, q: Request['query'], u: User, now: Date, noteReviewed=false, hallState?:HallReadState,recordTeams?:Team[]): Promise<unknown> {
        const direct=new DirectChat(),dm=path.match(/^\/direct-chats\/([^/]+)\/(messages|read|prefs)$/),open=path.match(/^\/teams\/([^/]+)\/direct-chats$/);
        if(open&&method==='POST')return direct.open(tx,u,uuid.parse(open[1]),b,now);
        if(path==='/me/direct-chat/unread'&&method==='GET')return direct.unread(tx,u.id,now);
        if(dm){const id=uuid.parse(dm[1]);if(dm[2]==='messages'&&method==='GET')return direct.list(tx,u.id,id,q,now);if(dm[2]==='messages'&&method==='POST')return direct.send(tx,u,id,b,now);if(dm[2]==='read'&&method==='PUT')return direct.read(tx,u.id,id,b,now);if(dm[2]==='prefs'&&method==='PUT')return direct.prefs(tx,u.id,id,b);}
        if(path==='/hall/report'&&method==='POST'&&b.targetType==='direct_chat')return direct.report(tx,u,b,now);
        const chat=new TeamChat(), chatRoute=path.match(/^\/teams\/([^/]+)\/messages(?:\/(read|prefs))?$/);
        if(path==='/me/team-chat/unread'&&method==='GET')return chat.unread(tx,u.id,now);
        if(chatRoute){const id=uuid.parse(chatRoute[1]);if(method==='GET'&&!chatRoute[2])return chat.list(tx,u.id,id,q,now);if(method==='POST'&&!chatRoute[2])return chat.send(tx,u,id,b,now);if(method==='PUT'&&chatRoute[2]==='read')return chat.read(tx,u.id,id,b,now);if(method==='PUT'&&chatRoute[2]==='prefs')return chat.prefs(tx,u.id,id,b);}
        if(path==='/hall/report'&&method==='POST'&&b.targetType==='chat')return chat.report(tx,u,b,now);

        if (path === '/buddies/link' && method === 'POST') return this.social.invite(tx, u, b, now);
        if (path === '/buddies/link/accept' && method === 'POST') return this.social.accept(tx, u, b, now);
        if (path === '/me/exports' && method === 'POST') return this.exports.create(tx, u.id, b, now);
        if (path === '/me/timer') {
            if (method === 'GET') return { draft: await tx.timerDraft.findUnique({ where: { userId: u.id } }), serverNow: now };
            if (method === 'POST') {
                z.object({}).strict().parse(b);
                const draft = await tx.timerDraft.upsert({ where: { userId: u.id }, create: { userId: u.id, startedAt: now }, update: {} });
                return { draft, serverNow: now };
            }
            if (method === 'PATCH' || method === 'DELETE') {
                const { id } = z.object({ id: uuid }).strict().parse(b);
                const draft = await tx.timerDraft.findUnique({ where: { userId: u.id } });
                ensure(!!draft && draft.id === id, '计时草稿已变化，请刷新');
                if (method === 'DELETE') {
                    await tx.timerDraft.delete({ where: { userId: u.id } });
                    return { draft: null, serverNow: now };
                }
                return { draft: draft!.endedAt ? draft : await tx.timerDraft.update({ where: { userId: u.id }, data: { endedAt: now, durationS: Math.max(0, Math.min(1800, Math.floor((+now - +draft!.startedAt) / 1000))) } }), serverNow: now };
            }
        }
        const day = dayKeyOf(now);
        const match = (regex: RegExp) => path.match(regex);
        if (path === '/me' && method === 'GET') {
            const [counts]=await tx.$queryRaw<Array<{total:bigint;today:bigint}>>`SELECT count(*) AS total,count(*) FILTER (WHERE day_key=${day}) AS today FROM record WHERE user_id=${u.id}::uuid`;
            return { appearance:await appearance(tx,u.id,now), user: safeUser(u), settings: u.settings, power: u.power, streak: visibleStreak(u, now), maxStreak: u.maxStreak, total: Number(counts.total), todayCount: Number(counts.today), canRescue: rescueAvailable(u, now) };
        }
        if (path === '/me/settings' && method === 'PATCH') {
            const data = settingsDto.parse(b);
            return tx.user.update({ where: { id: u.id }, data: { settings: { ...(u.settings as object), ...data } }, select: { settings: true } });
        }
        if (path === '/me/profile' && method === 'PATCH') {
            const data = profileDto.parse(b);
            if (data.nickname&&!noteReviewed)
                await this.wx.check(data.nickname, u.openid);
            const update=profileUpdate(u.settings,data);
            const next={nickname:data.nickname??u.nickname,settings:update.settings??u.settings};
            if((data.avatar!==undefined||data.nickname!==undefined)&&profileAvatar(next.settings)&&next.nickname.trim())update.settings={...(next.settings as object),profileVersion:1};
            return safeUser(await tx.user.update({ where: { id: u.id }, data: update }));
        }
        if (['/me/records', '/me/account'].includes(path) && method === 'DELETE') {
            z.object({ confirm: z.literal(true) }).strict().parse(b);
            if (path === '/me/account') {
                for (const t of await this.teams.active(tx, u.id)) {
                    const other = await tx.teamMember.findFirst({ where: { teamId: t.id, userId: { not: u.id }, leftAt: null }, orderBy: { joinedAt: 'asc' } });
                    if (t.ownerId === u.id) {
                        if (other) {
                            await tx.team.update({ where: { id: t.id }, data: { ownerId: other.userId } });
                            await tx.teamMember.update({ where: { id: other.id }, data: { role: 'owner' } });
                        }
                        else
                            await tx.team.update({ where: { id: t.id }, data: { disbandedAt: now } });
                    }
                    await tx.teamMember.updateMany({ where: { teamId: t.id, userId: u.id, leftAt: null }, data: { leftAt: now } });
                    await this.teams.assign(tx, t.id, now);
                    await this.teams.score(tx, t.id, day);
                }
                await tx.buddy.updateMany({ where: { OR: [{ aUser: u.id }, { bUser: u.id }] }, data: { status: 'unbound' } });
                for(const item of await tx.equipment.findMany({where:{userId:u.id}})){const paid=item.teamId&&await tx.teamEntitlement.findFirst({where:{teamId:item.teamId,itemId:item.itemId,OR:[{expireAt:null},{expireAt:{gt:now}}]}});const team=paid?await tx.team.findUnique({where:{id:item.teamId!}}):null;if(team&&!team.disbandedAt&&team.ownerId!==u.id)await tx.equipment.update({where:{ownerKey_slot:{ownerKey:item.ownerKey,slot:item.slot}},data:{userId:team.ownerId}});else await tx.equipment.delete({where:{ownerKey_slot:{ownerKey:item.ownerKey,slot:item.slot}}});}
                await tx.rewardGrant.deleteMany({where:{userId:u.id}});
                await this.moderation.erase(tx,u.id);
                await tx.notificationGrant.deleteMany({ where: { userId: u.id } });
                await tx.notification.deleteMany({ where: { userId: u.id } });
                await tx.user.update({ where: { id: u.id }, data: { nickname: '已注销蹲友', birthday: null, settings: { visibility: 'self' }, deletedAt: now, tokenVersion: { increment: 1 } } });
            }
            return this.records.clear(tx, u.id, now);
        }
        if (path === '/records' && method === 'POST')
            return this.records.create(tx, u, b, now,false,noteReviewed,recordTeams);
        if (path === '/records/backfill' && method === 'POST')
            return this.records.create(tx, u, b, now, true,noteReviewed,recordTeams);
        if (path === '/records/calendar' && method === 'GET') {
            const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(q.month);
            const start = new Date(month + '-01T00:00:00+08:00');
            const end = new Date(Date.UTC(Number(month.slice(0,4)), Number(month.slice(5)), 1) - 8*3600000);
            const rows = await tx.record.findMany({ where: { userId:u.id, ts:{gte:start,lt:end} }, select:{ts:true,isBackfill:true} });
            const days: Record<string,{date:string;count:number;backfill:number}> = {};
            for (const row of rows) {
                const date = new Date(+row.ts+8*3600000).toISOString().slice(0,10);
                const item = days[date] ||= {date,count:0,backfill:0};
                item.count++; if(row.isBackfill)item.backfill++;
            }
            return {month,days:Object.values(days)};
        }
        if (['/records', '/records/today'].includes(path) && method === 'GET') {
            const limit = z.coerce.number().int().min(1).max(50).parse(q.limit || 20);
            const cursor = q.cursor ? uuid.parse(q.cursor) : undefined;
            if (cursor && !await tx.record.findFirst({ where: { id: cursor, userId: u.id } }))
                throw notFound();
            const selected = q.date ? z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => { const d=new Date(value+'T00:00:00+08:00'); return Number.isFinite(+d)&&new Date(+d+8*3600000).toISOString().slice(0,10)===value; }, '日期无效').parse(q.date) : undefined;
            const start = selected ? new Date(selected+'T00:00:00+08:00') : undefined;
            const where = { userId: u.id, ...(selected ? {ts:{gte:start!,lt:new Date(+start!+86400000)}} : path.endsWith('today') ? { dayKey: day } : {}) };
            const rows = await tx.record.findMany({ where, orderBy: [{ ts: 'desc' }, { id: 'desc' }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
            const more = rows.length > limit;
            const items = rows.slice(0, limit);
            const [count,counted,backfill] = await Promise.all([tx.record.count({where}),tx.record.count({where:{...where,counted:true}}),tx.record.count({where:{...where,isBackfill:true}})]);
            return { items, nextCursor: more ? items[items.length - 1].id : null, count, counted, backfill };
        }
        let m = match(/^\/records\/([^/]+)\/reactions$/);
        if (m && method === 'GET') {
            const record = await tx.record.findUnique({ where: { id: uuid.parse(m[1]) } });
            if (!record || !await this.records.canView(tx, u.id, record.userId)) throw notFound();
            return { items: await tx.reaction.findMany({ where: { recordId: record.id, ...(record.userId === u.id ? {} : { fromUser: u.id }) }, select: { id: true, sticker: true, text: true, createdAt: true, sender: { select: { nickname: true } } }, orderBy: { createdAt: 'desc' }, take: 50 }) };
        }
        if (m && method === 'POST') {
            const r = await tx.record.findUnique({ where: { id: uuid.parse(m[1]) } });
            if (!r || r.userId === u.id || !await this.records.canView(tx, u.id, r.userId))
                throw notFound();
            const data = reactionDto.parse(b);
            if('sticker' in data&&data.sticker>=12){const inv=await inventory(tx,u.id,now);ensure(inv.items.some(i=>i.id==='sticker-party-pack'&&i.quantity>0),'尚未获得或贴纸包权益已撤销');}
            if('sticker' in data&&data.sticker>8&&data.sticker<12){const inv=await inventory(tx,u.id,now);ensure(inv.items.some(i=>i.id===['boss-cheer','boss-cool','boss-heart'][data.sticker-9]&&i.quantity>0),'尚未获得这张Boss贴纸');}
            if ('text' in data&&!noteReviewed) await this.wx.check(data.text, u.openid);
            // The write lock serializes this check; cached idempotent requests return before dispatch.
            const recentReplies=await tx.reaction.findMany({where:{fromUser:u.id,createdAt:{gt:new Date(+now-60000)}},select:{createdAt:true}});
            if(recentReplies.length>=20||recentReplies.filter(x=>+x.createdAt>+now-1000).length>=2)
                throw new BizError(429,3003,'回应太快啦，稍后再试');
            await tx.reaction.create({ data: { recordId: r.id, fromUser: u.id, toUser: r.userId, ...data, createdAt: now } });
            await this.growth.evaluate(tx, u, now);
            await this.growth.evaluate(tx, await tx.user.findUniqueOrThrow({ where: { id: r.userId } }), now);
            return { ok: true };
        }
        if (path === '/daily/rescue' && method === 'POST')
            return this.records.rescue(tx, u, now);
        if (path === '/daily/fortune' && method === 'GET') {
            return dailyFortune(u.id, now, config.FORTUNE_V1_ACTIVATE_AT);
        }
        if (path === '/buddies/invite' && method === 'POST') {
            const { code } = codeDto.parse(b);
            const other = await tx.user.findFirst({ where: { inviteCode: code, deletedAt: null } });
            if (!other || other.id === u.id)
                throw notFound();
            const old = await tx.buddy.findFirst({ where: { OR: [{ aUser: u.id, bUser: other.id }, { aUser: other.id, bUser: u.id }] } });
            ensure(!old || old.status === 'unbound', '已邀请或已绑定');
            return old ? tx.buddy.update({ where: { id: old.id }, data: { aUser: u.id, bUser: other.id, status: 'pending', acceptedAt: null } }) : tx.buddy.create({ data: { aUser: u.id, bUser: other.id } });
        }
        if (path === '/buddies/accept' && method === 'POST') {
            const id = uuid.parse(b.buddyId);
            const buddy = await tx.buddy.findFirst({ where: { id, bUser: u.id, status: 'pending' } });
            if (!buddy)
                throw notFound();
            await tx.buddy.update({ where: { id }, data: { status: 'active', acceptedAt: now } });
            for (const id of [buddy.aUser, buddy.bUser])
                await this.growth.evaluate(tx, await tx.user.findUniqueOrThrow({ where: { id } }), now);
            return { ok: true };
        }
        if (path === '/buddies' && method === 'GET') {
            const rows = await tx.buddy.findMany({ where: { status: { not: 'unbound' }, OR: [{ aUser: u.id }, { bUser: u.id }] } });
            return { items: await Promise.all(rows.map(async (x) => { const other = await tx.user.findUniqueOrThrow({ where: { id: x.aUser === u.id ? x.bUser : x.aUser } }); return { id: x.id, status: x.status, incoming: x.bUser === u.id, nickname: other.nickname, userId: other.id }; })) };
        }
        m = match(/^\/buddies\/([^/]+)(\/feed)?$/);
        if (m) {
            const buddy = await tx.buddy.findFirst({ where: { id: uuid.parse(m[1]), OR: [{ aUser: u.id }, { bUser: u.id }], status: { not: 'unbound' } } });
            if (!buddy)
                throw notFound();
            if (method === 'DELETE' && !m[2]) {
                await tx.buddy.update({ where: { id: buddy.id }, data: { status: 'unbound' } });
                await tx.share.updateMany({ where: { kind: 'buddy', userId: { in: [buddy.aUser, buddy.bUser] } }, data: { payload: { revoked: true } } });
                return { ok: true };
            }
            if (method === 'GET' && m[2]) {
                ensure(buddy.status === 'active', '尚未接受邀请');
                const other = buddy.aUser === u.id ? buddy.bUser : buddy.aUser;
                if (!await this.records.canView(tx, u.id, other))
                    return { items: [] };
                const rows = await tx.record.findMany({ where: { userId: other, ts: { gte: new Date(+now - 7 * 86400000) } }, orderBy: { ts: 'desc' }, take: 20 });
                return { items: await Promise.all(rows.map(r => this.records.redact(tx, u.id, r))) };
            }
        }
        if (path === '/teams/names' && method === 'GET') return this.teamOperations.names();
        if (path === '/teams/mine' && method === 'GET') {
            const all = await this.teams.active(tx, u.id);
            return { palTeams:all.filter(t=>t.type==='pal'),membership:await membership(tx,u.id,now), pal: all.find(t => t.type === 'pal') || null, couple: all.find(t => t.type === 'couple') || null };
        }
        if (path === '/teams' && method === 'POST') {
            const data = teamDto.parse(b);
            await this.teams.capacity(tx,u.id,data.type,now);
            if(!noteReviewed)await this.wx.check(data.name, u.openid);
            const t = await tx.team.create({ data: { ...data, ownerId: u.id, code: await this.teams.code(tx), codeExpireAt: new Date(+now + 86400000), crestSeed: Math.floor(Math.random() * 4096), createdAt: now } });
            await tx.teamMember.create({ data: { teamId: t.id, userId: u.id, type: t.type, role: 'owner', joinedAt: now } });
            return { team: t, code: t.code, codeExpireAt: t.codeExpireAt };
        }
        if (path === '/teams/preview' && method === 'GET') {
            const code = z.string().regex(/^[A-Z0-9]{6}$/).parse(q.code);
            const t = await tx.team.findFirst({ where: { code, codeExpireAt: { gt: now }, disbandedAt: null } });
            if (!t)
                throw notFound();
            return { name: t.name, type: t.type, crestSeed: t.crestSeed, count: await tx.teamMember.count({ where: { teamId: t.id, leftAt: null } }), requireApproval: t.requireApproval || t.type === 'couple' };
        }
        if (path === '/teams/join' && method === 'POST') {
            const { code,scene } = codeDto.extend({scene:z.string().min(1).max(32).optional()}).parse(b);
            const sourceScene=await joinScene(tx,scene,code);
            const t = await tx.team.findFirst({ where: { code, codeExpireAt: { gt: now }, disbandedAt: null } });
            if (!t)
                throw notFound();
            const approval = t.requireApproval || t.type === 'couple';
            if (approval) {
                await this.teams.capacity(tx,u.id,t.type,now);
                await tx.teamApplication.upsert({ where: { teamId_userId: { teamId: t.id, userId: u.id } }, create: { teamId: t.id, userId: u.id,scene:sourceScene }, update: { status: 'pending',scene:sourceScene } });
            }
            else
                await this.teams.add(tx, t.id, u.id, now);
            if(!approval&&sourceScene)await track(tx,sourceScene,'join',u.id+':'+t.id);
            return { team: { id: t.id, name: t.name }, needApproval: approval };
        }
        m = match(/^\/teams\/([^/]+)(?:\/(.*))?$/);
        if (m) {
            const id = uuid.parse(m[1]), action = m[2] || '';
            const t = await this.teams.access(tx, id, u.id);
            if (!action && method === 'GET')
                return { ...await this.teams.detail(tx, id, u.id, now), leadership: await this.teamOperations.leadership(tx,id,u.id,now), champion: await tx.teamWeekly.findFirst({ where: { teamId: id, settled: true, rank: 1, points: { gt: 0 } }, orderBy: { weekKey: 'desc' }, select: { weekKey: true } }) };
            if (action === 'daily' && method === 'GET') {
                const d = q.day ? z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(q.day) : day;
                const r = await this.teams.score(tx, id, d);
                return { s: r.s, k: r.k, fullAttendance: r.fullAttendance };
            }
            if (action === 'weekly' && method === 'GET') {
                const days = await tx.teamDaily.findMany({ where: { teamId: id, dayKey: { gte: weekKeyOf(day) } }, orderBy: { dayKey: 'asc' } });
                return { days, points: days.reduce((a, d) => a + Number(d.s), 0) };
            }
            if (action === 'report' && method === 'GET') {
                if (q.week) {
                    return (await tx.weeklyReport.findUnique({ where: { teamId_weekKey: { teamId: id, weekKey: String(q.week) } } }))?.payload || null;
                }
                return this.growth.report(tx, id, now);
            }
            if (action === 'anniversary' && method === 'PATCH') return this.couples.anniversary(tx,id,u,b,now);
            if (action === 'album' && method === 'GET') return this.couples.album(tx,id,u,q,now);
            if (action === 'competition' && method === 'GET') return this.competitions.overview(tx,id,u,now);
            if (action === 'competition' && method === 'POST') return this.competitions.register(tx,id,u,b,now);
            if (action === 'claim-leadership' && method === 'POST') return this.teamOperations.claim(tx,id,u,b,now);
            if (action === 'disband' && method === 'POST') return this.teamOperations.disband(tx, id, u, b, now);
            if (action === 'leave' && method === 'POST') {
                const count = await tx.teamMember.count({ where: { teamId: id, leftAt: null } });
                ensure(t.ownerId !== u.id || count === 1, '先把队长交给一位队友');
                await tx.teamMember.updateMany({ where: { teamId: id, userId: u.id, leftAt: null }, data: { leftAt: now } });
                if (count === 1)
                    await tx.team.update({ where: { id }, data: { disbandedAt: now } });
                await this.teams.assign(tx, id, now);
                await this.teams.score(tx, id, day);
                return { ok: true };
            }
            if (action === 'crest/reroll' && method === 'POST') {
                const key = `crest:${u.id}:${day}`;
                const n = await tx.auditLog.count({ where: { actor: u.id, action: key } });
                ensure(n < 3, '今天已经摇过三次了');
                await this.teams.access(tx, id, u.id, true);
                await tx.auditLog.create({ data: { actor: u.id, action: key, targetId: id, detail: {} } });
                return tx.team.update({ where: { id }, data: { crestSeed: Math.floor(Math.random() * 4096) }, select: { crestSeed: true } });
            }
            await this.teams.access(tx, id, u.id, true);
            if (!action && method === 'PATCH') {
                const data = teamPatchDto.parse(b);
                if (data.name&&!noteReviewed)
                    await this.wx.check(data.name, u.openid);
                return tx.team.update({ where: { id }, data });
            }
            if (action === 'code' && method === 'POST')
                return tx.team.update({ where: { id }, data: { code: await this.teams.code(tx), codeExpireAt: new Date(+now + 86400000) }, select: { code: true, codeExpireAt: true } });
            if (action === 'approve' && method === 'POST') {
                const data = z.object({ userId: uuid, accept: z.boolean() }).strict().parse(b);
                const a = await tx.teamApplication.findFirst({ where: { teamId: id, userId: data.userId, status: 'pending' } });
                if (!a)
                    throw notFound();
                if (data.accept)
                    await this.teams.add(tx, id, data.userId, now);
                await tx.teamApplication.update({ where: { id: a.id }, data: { status: data.accept ? 'accepted' : 'rejected' } });
                if(data.accept&&a.scene&&await tx.share.findUnique({where:{scene:a.scene}}))await track(tx,a.scene,'join',a.userId+':'+id);
                return { ok: true };
            }
            if (['kick', 'transfer'].includes(action) && method === 'POST') {
                const target = uuid.parse(b.userId);
                ensure(target !== u.id, '请选择另一位队友');
                const mem = await tx.teamMember.findFirst({ where: { teamId: id, userId: target, leftAt: null } });
                if (!mem)
                    throw notFound();
                if (action === 'kick') {
                    await tx.teamMember.update({ where: { id: mem.id }, data: { leftAt: now } });
                    await this.teams.assign(tx, id, now);
                    await this.teams.score(tx, id, day);
                }
                else {
                    await tx.team.update({ where: { id }, data: { ownerId: target } });
                    await tx.teamMember.updateMany({ where: { teamId: id, userId: u.id, leftAt: null }, data: { role: 'member' } });
                    await tx.teamMember.update({ where: { id: mem.id }, data: { role: 'owner' } });
                }
                return { ok: true };
            }
            if (action === 'boss/claim' && method === 'POST') {
                const input=z.object({weekKey:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()}).strict().parse(b);
                const currentWeek=weekKeyOf(day);
                let boss;
                if(input.weekKey&&input.weekKey!==currentWeek){const old=await tx.boss.findUnique({where:{teamId_weekKey:{teamId:id,weekKey:input.weekKey}}});ensure(old&&old.settledAt&&old.outcome==='defeated','该周没有可领取的已结算Boss奖励');boss={...old,killed:true};}
                else boss=await this.teams.boss(tx,id,now);
                ensure(boss.killed, 'Boss还没击破', 'BOSS_NOT_KILLED');
                if (!boss.claimed) {
                    await tx.boss.update({ where: { teamId_weekKey: { teamId: id, weekKey: boss.weekKey } }, data: { claimed: true } });
                    const end=dayStart(addDays(boss.weekKey,7));
                    const members=await tx.teamMember.findMany({where:{teamId:id,...(boss.settledAt?{joinedAt:{lt:end},OR:[{leftAt:null},{leftAt:{gte:end}}]}:{leftAt:null})},distinct:['userId']});
                    for (const mem of members) {
                        const recipient=await tx.user.findUnique({where:{id:mem.userId}});if(!recipient||recipient.deletedAt)continue;
                        await this.growth.unlock(tx, mem.userId, 'G06', now);
                        const latest=await tx.record.findFirst({where:{userId:mem.userId,counted:true,dayKey:{gte:boss.weekKey,lt:addDays(boss.weekKey,7)}},orderBy:{ts:'desc'}});
                        if(latest)await reward(tx,mem.userId,['boss-cheer','boss-cool','boss-heart'][parseInt(createHash('sha256').update(id+boss.weekKey+mem.userId).digest('hex').slice(0,8),16)%3],`boss:${id}:${boss.weekKey}`,latest.ts,now);
                        await tx.entitlement.create({ data: { userId: mem.userId, productId: `sticker_${Math.floor(Math.random() * 8) + 1}`, sourceKey: `boss:${id}:${boss.weekKey}:${mem.userId}` } });
                    }
                }
                return { ok: true };
            }
        }
        if (path === '/hall/overview' && method === 'GET') {
            return this.teams.hall(tx, u.id, now,hallState);
        }
        if (path === '/hall/leaderboard' && method === 'GET') return this.hall.leaderboard(tx,u.id,q,now);
        if (path === '/hall/neighbors' && method === 'GET') return this.hall.neighbors(tx,u.id,now);
        m=match(/^\/hall\/teams\/([^/]+)$/);
        if(m&&method==='GET')return this.hall.publicTeam(tx,u.id,uuid.parse(m[1]),now);
        if (path === '/hall/events' && method === 'GET') {
            const after = z.coerce.number().int().min(0).parse(q.after || 0);
            const h = await this.teams.hall(tx, u.id, now,hallState);
            return { items: h.events.filter(e => e.id > after) };
        }
        if (path === '/hall/report' && method === 'POST') return this.moderation.report(tx,u,b,now);
        if (path === '/me/reports' && method === 'GET') return this.moderation.mine(tx,u.id);
        if (path === '/ops/cases' && method === 'GET') return this.moderation.list(tx,u,q);
        if (path === '/ops/me' && method === 'GET') {const role=await tx.operator.findUnique({where:{userId:u.id}});return {role:role?.role||null};}
        m=path.match(/^\/me\/reports\/([^/]+)\/appeal$/);
        if(m&&method==='POST')return this.moderation.appeal(tx,u,uuid.parse(m[1]),b,now);
        m=path.match(/^\/ops\/cases\/([^/]+)\/resolve$/);
        if(m&&method==='POST')return this.moderation.resolve(tx,u,uuid.parse(m[1]),b,now);
        if(path==='/ops/products'&&method==='GET'){await this.moderation.access(tx,u.id);return {items:await tx.product.findMany({orderBy:{id:'asc'}})};}
        m=path.match(/^\/ops\/products\/([^/]+)$/);if(m&&method==='PATCH'){ensure((await this.moderation.access(tx,u.id)).role==='admin','仅管理员可管理商品');const update=z.object({active:z.boolean(),priceFen:z.number().int().min(100).max(100000)}).strict().parse(b);const result=await tx.product.update({where:{id:m[1]},data:update});await tx.auditLog.create({data:{actor:u.id,action:'product.update',targetId:m[1],detail:update,createdAt:now}});return result;}
        if(path==='/ops/orders'&&method==='GET'){await this.moderation.access(tx,u.id);return {items:await tx.order.findMany({orderBy:{createdAt:'desc'},take:100}),refunds:await tx.refundRequest.findMany({orderBy:{createdAt:'desc'},take:100})};}
        if(path==='/payments/catalog'&&method==='GET')return {enabled:paymentConfig().enabled,...await new Payments().catalog(tx,u.id,now)};
        if(path==='/payments/orders'&&method==='GET')return new Payments().list(tx,u.id);
        if(path==='/payments/orders'&&method==='POST'){const adapter=new PaymentAdapter(this.db,this.wx),cfg=adapter.ready();const order=await new Payments().create(tx,u,b,now,cfg.environment);return {orderId:order.id,parameters:await adapter.parameters(order,u.openid)};}
        const resumeOrder=path.match(/^\/payments\/orders\/([^/]+)\/resume$/);
        if(resumeOrder&&method==='POST'){z.object({}).strict().parse(b);const adapter=new PaymentAdapter(this.db,this.wx);adapter.ready();const order=await new Payments().resume(tx,u,uuid.parse(resumeOrder[1]),now);return {orderId:order.id,parameters:await adapter.parameters(order,u.openid)};}
        if(path==='/ops/health'&&method==='GET'){await this.moderation.access(tx,u.id);return operationalHealth(tx,now);}
        if(path==='/ops/tasks'&&method==='GET'){await this.moderation.access(tx,u.id);return {items:await tx.backgroundTask.findMany({orderBy:{updatedAt:'desc'},take:100})};}
        m=path.match(/^\/ops\/tasks\/([^/]+)\/retry$/);if(m&&method==='POST'){const role=await this.moderation.access(tx,u.id);ensure(role.role==='admin','仅管理员可以重试任务');const key=decodeURIComponent(m[1]);const task=await tx.backgroundTask.findUnique({where:{key}});ensure(task&&['failed','retry'].includes(task.status),'仅可重试失败任务');await tx.backgroundTask.update({where:{key},data:{status:'queued',attempts:0,nextRunAt:now,leaseUntil:null,error:null}});await tx.auditLog.create({data:{actor:u.id,action:'task.retry',targetId:key,detail:{kind:task.kind},createdAt:now}});return {queued:true};}
        if(path==='/me/reports/personal'&&method==='GET')return new PersonalReports().list(tx,u,now);
        if(path==='/me/reports/personal'&&method==='POST')return new PersonalReports().create(tx,u,b,now);
        m=path.match(/^\/me\/reports\/personal\/([^/]+)$/);if(m&&method==='GET')return new PersonalReports().get(tx,u,uuid.parse(m[1]),now);
        if(path==='/games/collection'&&method==='GET')return new Collection(this.teams).mine(tx,u,now);
        m=path.match(/^\/games\/board\/([^/]+)$/);if(m&&method==='GET')return new Collection(this.teams).board(tx,u,uuid.parse(m[1]),now);
        if(path==='/games/predictions'&&method==='GET')return new Predictions(this.teams,this.records).list(tx,u,now);
        if(path==='/games/predictions'&&method==='POST')return new Predictions(this.teams,this.records).create(tx,u,b,now);
        if(path==='/games/weather'&&method==='GET')return new Predictions(this.teams,this.records).weather(tx,u,now);
        if (path === '/me/inventory' && method==='GET')return inventory(tx,u.id,now);
        if (path === '/me/equipment' && method==='POST')return equip(tx,u.id,b,now);
        if (path === '/me/redeem' && method==='POST')return redeem(tx,u.id,b,now);
        if (path === '/achievements' && method === 'GET')
            return { items: await this.growth.list(tx, u.id) };
        if (path === '/achievements/mine' && method === 'GET')
            return { items: (await this.growth.list(tx, u.id)).filter(x => x.unlockedAt) };
        if (path === '/tiers' && method === 'GET')
            return { personal: tierOf('personal', u.power), teams: (await this.teams.active(tx, u.id)).map(t => ({ teamId: t.id, ...tierOf('team', Number(t.seasonPoints)) })) };
        if (path === '/persona/submit' && method === 'POST') {
            const answers = z.array(z.number().int()).length(8).parse(b.answers);
            let result;
            try {
                result = persona(answers);
            }
            catch {
                throw new BizError(400, 1001, '请选择全部题目');
            }
            await tx.testResult.upsert({ where: { userId: u.id }, create: { userId: u.id, answers, result, createdAt: now }, update: { answers, result, createdAt: now } });
            await tx.user.update({ where: { id: u.id }, data: { personaCode: result.typeCode } });
            return result;
        }
        if (path === '/persona/v2/submit' && method === 'POST') {
            const { version, answers } = z.object({ version: z.literal('persona-12-v1'), answers: z.array(z.union([z.literal(0),z.literal(1)])).length(12) }).strict().parse(b);
            const result = personaV2(answers);
            await tx.personaVersion.upsert({ where: { userId_version: { userId: u.id, version } }, create: { userId: u.id, version, answers, result, createdAt: now }, update: { answers, result, createdAt: now } });
            return result;
        }
        if (path === '/persona/v2/result' && method === 'GET') return (await tx.personaVersion.findUnique({ where: { userId_version: { userId: u.id, version: personaV2Content.version } } }))?.result || null;
        if (path === '/persona/result' && method === 'GET')
            return (await tx.testResult.findUnique({ where: { userId: u.id } }))?.result || null;
        if (path === '/cards' && method === 'POST') return new Cards(this.couples,this.social,this.teams,this.growth).create(tx,u,b,now);
        if (path === '/share/track' && method === 'POST') {
            const data = z.object({ scene: z.string().max(32), action: z.enum(['expose', 'open', 'test_done', 'join', 'card_save', 'card_gen']) }).strict().parse(b);
            if (!await tx.share.findUnique({ where: { scene: data.scene } }))
                throw notFound();
            await tx.shareEvent.create({ data });
            return { ok: true };
        }
        if (path === '/notify/history' && method === 'GET') return this.notify.history(tx, u.id);
        if (path === '/notify/revoke' && method === 'POST') {
            const template = z.enum(['daily_remind', 'weekly_report', 'rank_up', 'last_one', 'team_chat', 'direct_chat']).parse(b.template);
            return this.notify.revoke(tx, u.id, template, now);
        }
        if (path === '/notify/templates' && method === 'GET')
            return this.notify.list();
        if (path === '/notify/grant' && method === 'POST') {
            const template = z.enum(['daily_remind', 'weekly_report', 'rank_up', 'last_one', 'team_chat', 'direct_chat']).parse(b.template);
            return this.notify.grant(tx, u.id, template, now);
        }
        if (path === '/notify/prefs' && method === 'PATCH') {
            const s = settingsDto.parse(b);
            await tx.user.update({ where: { id: u.id }, data: { settings: { ...(u.settings as object), ...s } } });
            return { ok: true };
        }
        if (config.APP_ENV === 'local' && path === '/dev/time-travel' && method === 'POST') {
            const days = z.number().int().min(-365).max(365).parse(b.days);
            await this.db.redis.set('dev:clock', days * 86400000);
            return { days };
        }
        if (config.APP_ENV === 'local' && path === '/dev/settle' && method === 'POST') {
            const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(q.day || addDays(dayKeyOf(now), -1));
            await this.teams.settle(tx, day, now);
            await this.teams.snapshot(tx, now, true);
            return { ok: true };
        }
        throw notFound();
    }
}
