# 通通派对 Beta · 本地开发与验收

本项目已实现原生微信小程序与 NestJS API。主数据存 PostgreSQL，Redis 用于限流、任务锁、活跃窗口和可重建榜单。支付/生产发布不属于本轮。

交付配套：[实际验收记录](验收记录.md) · [接口补充](接口补充.md) · [内容与规则](内容与规则.md)。完整验收仍有未完成项，详见验收记录。

## 直接看新版 UI

```sh
pnpm dev:ui
```

打开 http://127.0.0.1:3200。这是 v4.2「软萌便便」设计预览，复用原生页面模板和样式，无第三方前端或 UI 组件依赖。支持记录、贴纸、切页、深浅主题、375/390 宽度和空态/离线切换。预览使用示例数据，不写数据库；微信邀请、存图和业务管理需回到原生小程序验证。页面更新后刷新浏览器。详见 [UI 改版记录](UI-v4改版记录.md)。

## 开始运行

推荐环境：Node 22（至少22.14）、pnpm 11.25、Docker Desktop。

```sh
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env
pnpm dev:docker
```

完整容器启动命令会启动 PG16 / Redis7 / Node22 API，应用迁移并初始化内容。API 为 `http://127.0.0.1:3100`，健康检查 `/health`。

需要在宿主机开发 API 时：

```sh
docker compose up -d postgres redis
pnpm db:deploy
pnpm db:seed
pnpm dev
```

`.env` 在根目录读取，不进入版本控制。默认独立端口：PostgreSQL 57432、Redis 58379、API 3100。端口被占用时修改 Compose 的 PG_PORT/REDIS_PORT 与 DATABASE_URL/REDIS_URL；不要复用其他项目的库。

本次会话采用独立临时原生数据库（Docker daemon不可用）：PG目录 `/private/tmp/tongtong-pg`，端口57432；Redis端口58379。根目录 `.env` 已配置该本地环境。它们是临时开发环境，数据应在停止环境前导出，不作为生产存储。切换到 Docker 前停止本任务原生服务或改端口。

## 小程序

微信开发者工具导入项目根目录，`miniprogramRoot` 已指向 `apps/miniapp/`。本地配置在 `apps/miniapp/config.js`：

- `apiBase` 指向本地 API；真机需要改为电脑的局域网地址，并按需设置 API LISTEN_HOST。
- `local=true` 使用开发账号 `demo1`；“我的 → 设置 → 本地测试账号”可切到 demo2/demo3 或输入新账号。
- 本地3个默认账号只有身份，没有伪造记录或队伍。可使用各自搭子码 DEMO01/02/03 绑定，使用建队返回的队伍码加入。
- 游客 AppID `touristappid` 可用于手工模拟器调试，但当前开发者工具的自动化接口可能拒绝游客 AppID；完整自动化与真机验证需要有效的测试/正式 AppID。
- 生产使用 `local=false`，后端 `APP_ENV=prod`、`WX_MOCK=false`，配置真实 AppID/Secret。非local启用mock会在启动时失败。

## 功能入口

首页记录（快速记按钮）→ 结果 → 卡片；历史页可补记前两天。
队伍页可建队、加入、审批、改名、刷新队伍码、摇队徽；队长点队友姓名可转交或移出。
大厅展示同人数池的圈内榜单、本人位置和事件；每5分钟快照，低人数显示“刚开张”。
人格测试支持未登录答题；保存结果时登录。四种卡面由Canvas绘制；本地只画“测试码不可扫描”占位。
设置提供主题、减弱动效、可见范围、备注权限、昵称、生日、数据清理及注销。减弱动效保存在本机，不新增服务端字段。搭子和队伍均可选择八枚原创贴纸，发送失败保留选择面板。

## 数据与规则

- 规则补全见 `内容与规则.md`；代码内容源在 `packages/shared/src/content.json`。
- `pnpm assets` 生成原创图标、形状和50枚勋章。`pnpm build` 同步小程序共享模块，客户端只携带测试题与人格定义，不下发隐藏勋章条件。
- 积分使用 Decimal(12,2)。主键改为 UUID，以避免小程序 JSON 中 bigint 精度问题。
- 第4次和间隔不足180秒的记录正常保存、不计分。补记不计分。救回不回填团队历史分。
- 已结算日冻结；退出/踢人只重算未结算当天。新成员次日纳入全勤分母。
- 比赛周一04点切周；周报周日20点切窗，周日晚间进入下张周报，排名注明快照时间。
- 周倍率配置键 `competition:YYYY-MM-DD`，只接受1/1.15/1.3，默认1；赛季锚点首次seed写入，之后不自动移动。
- 本地清理及注销操作须在页面确认。记录、回应、卡片、成长数据立即清理；已结算队伍成绩保留去标识化明细；注销访问立即撤销，身份字段7天后清除。

## 微信能力边界

登录、文本审核、码生成和订阅发送已封装适配器。local使用模拟登录与明确测试码；文本含 `[risk]` 可验证风险提示。真实内容审核失败时不放行。

通知默认无模板，设置页不会请求授权。配置 `WX_NOTIFY_TEMPLATES` 后，用户点按钮通过 `wx.requestSubscribeMessage` 明确授权，每次授权只记一个额度。模板JSON示例见 `.env.example`；`field` 必须对应微信审核通过模板中的thing字段。发送每人每天最多2条；未知发送结果不自动重试。local只标记mock，不发送微信消息。

## 测试

```sh
pnpm lint
pnpm test
pnpm build
pnpm test:integration # 需本地API已运行；使用随机前缀测试账号
```

结算测试要求独立schema，防止时间旅行影响正在体验的账号：

```sh
export DATABASE_URL='postgresql://tongtong:local_only@127.0.0.1:57432/tongtong?schema=settlement'
export REDIS_URL='redis://127.0.0.1:58379/2'
pnpm db:deploy
pnpm db:seed
pnpm test:settlement
```

CI已配置Node22/PG16/Redis7的安装、检查、集成及结算测试；需推送到远端后才会实际运行，不把配置文件当作CI通过证据。

## 验收限制

本地代码与数据库测试、模拟器读取数据，不能证明真机相册保存、微信内容审核、小程序码扫码、订阅消息送达或性能指标达标。这些都需要微信账号和真机进一步验证。

Beta采用数据库事务锁串行化状态变更，优先保证幂等和数据一致；尚未完成100QPS读/20QPS写压测。发布前需要进一步收窄锁粒度及压测。生产HTTPS/Nginx、备份、监控告警、隐私政策主体信息与审核材料仍按Release阶段单独配置。


## 原型落地复验（2026-11-11）

当前原型直接读取原生 WXML/WXSS，15 个页面位于 `apps/miniapp/pages`，正式页面通过 `utils/request.js` 连接 API，不使用原型示例数据。此次补齐搭子八枚贴纸选择、历史形态图和可即时切换的减弱动效设置。

已构建后可启动无文件监听的 API（适用于本机 watch 文件句柄不足）：

```sh
pnpm start:local
pnpm test:native
```

`test:native` 在隔离账号下运行真实小程序页面控制器，wx.request 适配到本地 HTTP；它验证业务控制器和 API 联动，不模拟微信渲染器。完成记录、结果、历史、组队、大厅、我的、搭子、勋章、设置、周报空态、人格测试、记录卡片接口和离线缓存检查。

本次检查：26 项单元测试、63 项数据库/Redis 集成检查、原生控制器联调均通过；20 个官方 WXML 模板编译通过。源码及资源 172.8 KiB（不等于微信上传包体）。

微信官方 CLI 打开项目返回“此 AppID 不存在”；当前 `touristappid` 不支持该自动化路径。需要本项目有效的小程序 AppID 才能继续模拟器/真机验收，未借用其他项目 AppID。当前浏览器仍为明确标注的设计示例，不能视为微信真机运行。

## AppID 配置更新

已配置用户提供的有效 AppID，官方 CLI 成功打开 poop-pal 项目，并在开发者工具观察到原生首页加载本地 API 数据。此前占位 AppID 的打开阻塞已解除。仍使用 local 登录适配；未配置 AppSecret、未切换真实微信登录、未上传或发布。完整原生交互和真机存图仍需继续验收。

后续原生验证已完成：见 [原生模拟器验收](原生模拟器验收.md)，含真实模拟器截图、28 项单元测试与 10 项原生流程检查。当前 AppID 打开阻塞已解除，实际相册和真实微信服务仍待真机验收。
