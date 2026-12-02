# 首页互动、单队展示与队内聊天交付记录

2026-11-13。本轮正式后端发布已经用户授权；未上传微信体验版、未提审、未发布小程序。

## 实现

首页计时/快速记同排，吉便在角色上方，移除首页队伍区域；返回为箭头。72条吉便和24条互动文案在 home-copy-v2 中版本化；原12条保留，2026-11-14业务日起新生成吉便使用扩展池。连点互动完全在本机执行。前端只展示首个有效队伍，创建/加入前重新检查已有队伍，后端会员容量不变。

新增队内文字/8枚贴纸聊天、当前成员鉴权、入队时间隔离、30天保留、消息ID去重、顺序号、未读数、阅读游标、举报隐藏和订阅任务。读取不使用前端离线缓存；隐藏消息通过增量同步移除。聊天写请求不复用通用响应缓存，退队、重入队、过期或隐藏后不能重放旧内容。

## 接口

均位于 `/api/v1`，需要JWT。写接口沿用 Idempotency-Key；消息重试还必须复用 clientId。

| 方法与路径 | 请求/用途 |
|---|---|
| GET /teams/:id/messages | before 或 after 序号，changedSince ISO时间；每页50条；返回items/more/syncAt/removed/retainedSince |
| POST /teams/:id/messages | clientId，text(1–200字符)或sticker(1–8)，二选一 |
| PUT /teams/:id/messages/read | seq，实际可见消息最大序号；0仅心跳 |
| PUT /teams/:id/messages/prefs | enabled布尔值 |
| GET /me/team-chat/unread | available/total/items，含每队count/summary/readSeq |
| POST /hall/report | targetType=chat、targetId、reason |
| POST /notify/grant 或 revoke | template=team_chat |

消息每人每分钟20条、每秒2条，聊天阅读心跳单独限流。后台停止前端轮询。订阅需有效匹配模板和用户授权；无模板显示待配置。

## 正式后端证据

- 发布镜像：tongtong-api:chat-20261113。
- 镜像ID：sha256:293478c08f906728bc0d65ba9ef02a4bc7fc050767e04cfd0a84cd1ad95701df。
- 从正式 login-profile 镜像源码做增量补丁，未带入工作区其他性能改动。
- 增量迁移：202611130025_team_chat，已执行；不回填历史、不重算排名、不修改会员容量。
- 备份：/opt/tongtong/backups/tongtong-20261113T134710Z-442538.dump。
- 服务器 Node 22.23.4 / PostgreSQL 16.15 / Redis 7.4.12 隔离 schema：聊天并发去重、未读、成员边界、重入队、举报证据、隐藏、提醒合并、分页、30天清理和序号连续测试通过。
- 正式容器 healthy；公网 /health HTTP200，db=ok、redis=ok、env=prod。
- 公网未认证未读接口401；用服务端内部短期令牌做已认证只读验收，未读接口200/code0/available=true。
- 正式 /notify/templates 没有 team_chat。微信外部提醒未配置、未验收，未发送测试通知给真实用户。
- 服务器证据：/opt/tongtong/releases/chat-20261113/ 下 build.log、integration-final.log、migrate.log；发布包 payload.tgz。

## 本地运行（不用 Docker）

本地API：http://127.0.0.1:3100/api/v1，`pnpm start:local`。本机PostgreSQL17使用 /tmp/tongtong-chat-pg、端口57432；Redis端口58379。它们是隔离本地测试数据，不连接正式数据库。本机Node25与PG17不视为目标版本验收；服务器已用实际PG16/Redis7运行独立测试。

示例预览：http://127.0.0.1:3200，`pnpm dev:ui`；仅示例数据。

原生本地工程：output/miniapp-chat-local；可上传工程：output/miniapp-chat-release（正式AppID与正式API，未上传）。

## 验证边界

lint、104项测试、build及35份原生WXML模板编译通过，日志在本目录。原生375/390宽度真实本地发送、随机动作、计时同排与双主题通过。逐页原生截图和矩阵运行日志也存于本目录；UI fixture截图只证明布局，不能证明业务流程。中途自动化超时及请求mock恢复异常已通过重开本次项目恢复，最终375/390矩阵均完成：29页×双主题及记录/确认/回应弹层；箭头检查0越界，记录保存按钮均在可见区域。

待验收：真机键盘/后台恢复、微信内容审核拒绝实测、订阅模板匹配与真实送达、微信服务类目审核结论。

## 回退

将 /opt/tongtong/shared/images.env 的 TONGTONG_IMAGE 改回 tongtong-api:login-profile-20261113，执行当前部署目录 deploy/server-control.sh start。新增表/列保持，不删除聊天数据；旧客户端兼容。不要为回退应用而恢复整库覆盖发布后的用户记录。需要数据库恢复时单独审批并先演练。

## 隐私说明增补（发布前同步微信后台）

为提供队伍内交流，我们处理用户主动发送的文字和预置贴纸、发送时间、队伍成员关系、昵称头像及阅读进度。消息仅当前队伍成员可访问，且仅可访问本人本次入队后的消息，保留最近30天；退出后失去访问权。订阅提醒仅在主动授权后发送通用提示，不含消息原文；可关闭提醒。举报相关证据进入受限运营复核流程；注销后的个人聊天内容按既有删除流程处理。

加入群聊可能影响当前服务类目及后台隐私声明；尚未获得微信后台确认，不能以健康管理类目已配置代表新增聊天已获准。

追加HTTP回归：http.log 记录本地真实登录、入队、发送、重复请求、未读及退队后重放旧POST被403拒绝，全部通过。

补充：运营页聊天举报的隐藏按钮已修正为 hide_chat，并通过原生模板编译；该最后调整的额外模拟器复核遇到自动化响应超时，不计为通过。可上传包为 output/tongtong-1.0.3-chat.zip，包含最后的弹窗互动复位与运营按钮修复。
