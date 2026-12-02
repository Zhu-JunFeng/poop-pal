# 03 · API 契约

> 2026-11-11 Beta实现补充：已确认规则与实现差异统一见 [本地开发与验收](../docs/implementation/README.md) 和 [内容与规则](../docs/implementation/内容与规则.md)。历史伪代码不直接作为运行代码使用。

Base：`https://<API_DOMAIN>/api/v1`
认证：`Authorization: Bearer <JWT>`（除 `/auth/login`、`/pay/notify`）
响应：`{ code, message, data, requestId }`；HTTP 状态码同时表达语义（200/400/401/404/409/429/500）。

## 3.0 通用规则

| 项 | 规则 |
|---|---|
| 时间 | 请求与响应一律 ISO8601 UTC 字符串；`day_key` 用 `YYYY-MM-DD` |
| 分页 | 游标模式：`?cursor=<opaque>&limit=20`（limit ≤ 50），返回 `{ items, nextCursor }` |
| 幂等 | 写接口支持 `Idempotency-Key` 头（客户端生成 uuid），服务端 Redis 缓存 24h |
| 限流 | 按 openid：读 60/min，写 20/min，支付 5/min；超限 429 + `code=3003` |
| 时区 | 服务端一律 Asia/Shanghai 算 dayKey，客户端不参与 |
| 版本 | 路径带 `v1`；破坏性变更走 `v2`，不原地改字段 |

## 3.1 鉴权

### `POST /auth/login`
```json
// req
{ "code": "wx.login 的 code", "inviteCode": "可选，6 位" }
// res
{ "token": "jwt", "refreshToken": "jwt", "isNew": true, "user": { "id":"", "nickname":"", "personaCode":null } }
```
流程：code2session → upsert users → 若带 inviteCode 则记录邀请关系（用于搭子/队伍引导）→ 签发 JWT（access 7d，refresh 30d）。

### `POST /auth/refresh` `{ refreshToken }` → `{ token }`
### `GET /me` → `{ user, settings, power, streak, todayCount, canRescue }`
### `PATCH /me/settings` `{ visibility?, noteVisible?, sound?, theme?, lastOneNotify? }`

## 3.2 记录

### `POST /records`
```json
{ "ts": "2026-11-10T00:30:00Z", "shape": 1, "feeling": 2, "durationS": 180,
  "placeTag": "office", "note": "带薪思考人生" }
```
返回：
```json
{ "record": {...}, "review": { "text": "...", "source": "template" },
  "streak": 13, "todayCount": 2, "power": 87,
  "achievements": [{ "code":"A01", "name":"第一次", "rarity":"common" }],
  "teamImpact": { "teamId":"", "todayS": 0, "fullAttendance": false } }
```
规则：`ts` 允许 ±12h 内调整；`dayKey` 服务端算；同一 `Idempotency-Key` 只落一条。

### `GET /records?cursor&limit` → 我的记录（按 ts desc）
### `GET /records/today` → `{ items, count, counted }`
### `POST /records/backfill` 同 POST /records，多 `isBackfill=true`（不计连击/出勤）
### `POST /records/:id/reactions` `{ sticker: 1-8 }` → `{ ok: true }`

## 3.3 每日

### `GET /daily/fortune` → `{ index, level, text, canDraw }`（每天一次，重复取同一条）
### `POST /daily/rescue` → `{ ok, streak }`（断签 24h 内、30 天限 1 次）

## 3.4 搭子

| 方法 | 路径 | 说明 |
|---|---|---|
| `POST` | `/buddies/invite` `{code}` | 用邀请码发起绑定，状态 pending |
| `POST` | `/buddies/accept` `{buddyId}` | 接受 |
| `GET` | `/buddies` | 列表（含今日状态） |
| `DELETE` | `/buddies/:id` | 解绑 |
| `GET` | `/buddies/:id/feed` | 对方近 7 天记录（按可见范围裁剪） |

## 3.5 队伍

### `POST /teams`
```json
{ "type": "pal", "name": "带薪思考人生队", "requireApproval": false }
```
→ `{ team, code, codeExpireAt }`；`type=couple` 时创建后进入"待对方确认"状态。

### `POST /teams/join` `{ code }` → `{ team, needApproval }`
### `GET /teams/mine` → `{ pal: Team|null, couple: Team|null }`
### `GET /teams/:id` → `{ team, members[], todaySummary, boss }`
`members[]`：`{ userId, nickname, role, todayRecorded, time, shape, streak }`（按可见范围裁剪，不返回备注）。
### `PATCH /teams/:id` `{ name?, crestSeed?, requireApproval? }`（队长）
### `POST /teams/:id/crest/reroll` → `{ crestSeed, crest }`（每人每天 3 次）
### `POST /teams/:id/leave` / `POST /teams/:id/kick` `{userId}`
### `GET /teams/:id/daily?day` → `{ s, k, memberScores[], fullAttendance, rank, poolSize }`
### `GET /teams/:id/weekly?week` → `{ points, days[], rank }`
### `GET /teams/:id/report?week` → `{ payload }`（周报，含 3 个奖项）
### `POST /teams/:id/predictions` `{ targetUserId, guessTime:"08:30" }`
### `POST /teams/:id/boss/claim` → `{ ok, rewards }`（击杀后领奖，幂等）

## 3.6 大厅

### `GET /hall/overview`
```json
{ "online": { "global": 12438, "shard": 24, "mode": "global|shard|bootstrap" },
  "banner": { "title":"本周：厕所奥运会", "myRank":3, "totalTeams":17, "endsAt":"" },
  "myTeam": { "id":"", "name":"", "tier":"silver", "points":1204, "todayS":96, "rank":3, "gapToNext":0.4 },
  "rivals": [{ "id":"", "name":"", "points":1205, "rank":2, "crestSeed":88 }],
  "events": [{ "id":1, "text":"「六楼东侧战略小队」刚刚达成 5 连", "ts":"" }] }
```
### `GET /hall/leaderboard?scope=shard&limit=10` → `{ rows:[{rank,name,points,tier}], myRank, total }`
### `GET /hall/events?after=<id>` → 增量播报
### `POST /hall/report` `{ targetType:"team_name|event", targetId }` 举报

## 3.7 成长

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/achievements` | 全部 50 枚 + 我的进度 |
| `GET` | `/achievements/mine` | 已解锁（勋章墙用） |
| `GET` | `/tiers` | 个人/队伍两套段位与当前值 |
| `POST` | `/persona/submit` `{answers:[1..8]}` | 返回 `{typeCode, typeName, tagline, bars, bestBuddy}` |
| `GET` | `/persona/result` | 上次结果 |

## 3.8 传播

### `POST /share/track` `{scene, action}`（前端埋点，静默失败不阻塞）
### `GET /scene/:scene` → `{ kind:"test|team|card", payload }` 扫码落地解析
scene 规则：3 位渠道 + 3 位动作 + 6 位邀请人，例 `WCH001TST000001`（≤32 字符，符合 `wxacode` 限制）。

## 3.9 支付（详见 tech/06）

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/pay/products` | 商品目录（含 iOS 展示价） |
| `POST` | `/pay/order` `{productId}` | 创建订单，返回支付参数 `{signData, paySig, signature, outTradeNo}` |
| `GET` | `/pay/order/:outTradeNo` | 查订单状态 |
| `POST` | `/pay/notify` | 微信发货回调（无 JWT，验签） |
| `POST` | `/pay/restore` | 恢复购买（query_order 批量核对） |

## 3.10 通知

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/notify/templates` | 可用模板与授权状态 |
| `POST` | `/notify/grant` `{template}` | 客户端授权成功后登记额度 |
| `PATCH` | `/notify/prefs` | 开关（lastOne 默认关） |

## 3.11 错误码与业务错误

| code | http | 含义 |
|---|---|---|
| 0 | 200 | 成功 |
| 1001 | 400 | 参数错误（附 `fields`） |
| 2001 | 401 | 未登录/token 无效 |
| 2002 | 401 | token 过期（客户端用 refresh 换） |
| 3001 | 404 | 资源不存在 |
| 3002 | 409 | 冲突（重复加入、已满员、已绑定） |
| 3003 | 429 | 限流 |
| 3004 | 422 | 内容安全未通过（附 `suggestion`） |
| 4001 | 200 | 业务失败，`subCode` 见表 |

业务 subCode：

| subCode | 场景 |
|---|---|
| `REC_LIMIT` | 今日计分已满（第 4 次不计分，仍可保存） |
| `REC_TOO_FAST` | 距上条 < 3 分钟 |
| `TEAM_FULL` | 队伍已满 8 人 |
| `TEAM_TYPE_CONFLICT` | 已有同类型活跃队且超出上限（搭子队免费 1 / 会员 3；情侣队 1） |
| `COUPLE_PENDING` | 情侣邀请待对方确认 |
| `BOSS_NOT_KILLED` | Boss 未击杀不可领奖 |
| `PAY_IOS_VERSION` | 微信版本 < 8.0.68 |
| `PAY_ORDER_STATE` | 订单状态不允许该操作 |

## 3.12 前后端联调约定

- 前端只依赖 `code` 与 `data`，不解析 `message`。
- 所有列表接口必须能返回空数组，不允许 `null`。
- 时间字段统一 `ISO8601` 字符串，前端用 `utils/format.js` 转相对时间（"今天 08:42"）。
- **禁止**在接口里返回 openid、session_key、他人备注原文。
- 每个接口的错误分支必须在 `tech/07` 有对应用例。

## 3.13 开发专用接口（仅 local/staging 注册，prod 404）

| 方法 | 路径 | 说明 |
|---|---|---|
| `POST` | `/dev/time-travel` `{days}` | 服务端时间偏移，用于验证连击/结算/周报 |
| `POST` | `/dev/reset` | 清空测试数据并重跑 seed |
| `POST` | `/dev/settle?day=` | 手动触发日结算（幂等） |

> 启动时按 `NODE_ENV` 决定是否注册该模块；代码里不得出现"仅注释说明"，必须真的不挂载路由。

## 2026-11-13 增量：队内聊天

已增加消息发送/分页、已读游标、未读汇总、提醒偏好及聊天举报接口。参数、消息可见性、保留期限与错误重试契约见 [聊天交付记录](../docs/implementation/chat-20261113/README.md)。当前成员关系在每次请求重新校验，聊天消息不复用通用写入响应缓存；客户端使用相同 clientId 重试发送。微信外部订阅提醒缺少匹配模板时返回待配置，不能作为已送达能力验收。
