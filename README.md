# 通通派对 · PoopPal

把日常小事记下来，和熟悉的人轻松互动。

通通派对是一款原生微信小程序，提供个人排便记录、历史日历、搭子互动、队伍聊天、成长勋章和趣味「便格测试」。项目包含小程序、API、数据库迁移、共享规则、测试与部署脚本。

> 用于日常记录与娱乐互动，不提供医疗诊断或健康建议。生产数据、密钥和数据库备份不属于本仓库。

## 功能

- **日常记录**：快速记、计时、形态与感受、备注、补记，以及手账式历史日历。
- **搭子与队伍**：搭子邀请、日常查看、多次贴纸和文字回应、成员记录摘要、队伍管理、队内聊天与私聊。
- **成长与回顾**：勋章、收藏、装扮、个人报告、周报和纪念卡片。
- **趣味玩法**：便格测试、每日签文、队伍挑战与大厅。
- **账号与隐私**：微信登录、头像昵称、可见范围、数据导出和注销流程。
- **服务能力**：幂等请求、内容审核适配、限流、定时任务、支付校验与权益恢复。

支付、订阅消息、内容审核和小程序码需要相应微信权限及真实配置；本地模拟结果不等于生产能力已开通。

## 技术栈

| 层次 | 实现 |
| --- | --- |
| 小程序 | JavaScript、WXML、WXSS、自定义组件与 Canvas |
| 服务端 | Node.js 22、TypeScript、NestJS 10 |
| 数据 | PostgreSQL 16、Prisma 5、Redis 7 |
| 工程 | pnpm workspace、Jest、Docker Compose、GitHub Actions |

## 目录

```text
apps/miniapp/       微信小程序页面、组件、样式和客户端逻辑
apps/api/          API、领域逻辑、Prisma schema、迁移和测试
packages/shared/   前后端共享规则、内容与类型
scripts/           构建、验收、原生模拟器与发布准备脚本
deploy/            服务器部署、备份和恢复脚本
design-preview/    本地示例界面预览
tech/              架构、接口与技术设计文档
docs/              产品设计、开发说明与验证记录
```

## 本地运行

需要 Node.js 22、pnpm（版本见 `package.json`）、Docker Compose，以及微信开发者工具。

```sh
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env

# 先启动本地 PostgreSQL 与 Redis
# 修改过本地数据库密码时，同时更新 .env 中的 DATABASE_URL。
docker compose up -d postgres redis
pnpm build
pnpm db:deploy
pnpm db:seed
pnpm dev
```

API 默认监听 `http://127.0.0.1:3100`。本地环境与健康接口以 `.env` 和服务端配置为准。

在微信开发者工具中导入项目根目录，确认 `apps/miniapp/config.js` 的 `apiBase` 指向本机 API，`local: true` 只用于本地模拟登录。例如本地 API 配置为 `apiBase: 'http://127.0.0.1:3100/api/v1'`。客户端配置与 `.env` 相互独立；真机需要能访问的服务地址。本地排查可以在开发者工具中关闭域名校验，正式包必须使用合法 HTTPS 域名并开启校验。

也可以使用 `pnpm dev:docker` 启动包含 API 的容器环境。需要示例界面时运行 `pnpm dev:ui`；示例预览不读取真实用户记录。

## 验证

```sh
pnpm lint
pnpm test
pnpm build
```

需要数据库和运行中 API 的验收单独执行：

```sh
pnpm test:integration
pnpm test:extras
```

时间旅行、结算和并发测试应使用独立数据库或 schema，避免影响日常开发数据。原生模拟器验收还需要微信开发者工具；相关命令见 `scripts/` 和开发说明。

## 打包与发布

```sh
node scripts/build-miniapp-release.mjs
```

该命令复制最新小程序代码到 `output/miniapp-production/`，使用脚本中指定的正式 HTTPS API，设置 `local: false` 并开启域名校验。上传前检查目标地址与 AppID。

**构建、上传微信开发版本、提交审核、审核通过、正式发布是不同步骤。** 本命令只准备客户端包，不部署后端、不提交审核，也不发布上线。生产配置与沙箱支付配置分别管理。

不要直接上传带本地地址的源码目录。发布产物默认不进入 Git；每次发布应保留版本号、代码提交和验证记录，以便追溯。

## 配置与数据

- `.env.example` 仅提供变量名和本地示例；真实 `.env`、微信密钥、支付密钥与备份必须留在仓库外。
- 不要在小程序客户端存放服务端密钥；AppID 是应用标识，不是密钥。
- 个人日历按北京时间自然日展示；竞技切日在现有规则中为 04:00，两种口径不可混用。
- 修改历史数据、空值或计分语义前，先明确兼容和回填方案。
- 目前没有完整的应用内历史日活看板；最近活跃时间、登录人数、记录人数和微信后台访问人数属于不同口径。
- 本地工作树可能包含尚未部署的后端实现，不能以 GitHub 源码推断生产服务已更新。

## 文档

- [本地开发与验收](docs/implementation/README.md)
- [架构与技术设计](tech/00-总览与架构.md)
- [API 契约](tech/03-API契约.md)
- [部署与运维设计](tech/09-部署与运维.md)
- [产品定位](PRODUCT.md) · [设计规范](DESIGN.md)
- [原产品方案与早期实现归档](docs/产品方案与早期实现归档.md)

历史文档可能描述不同阶段的设计或验收结果，接口与运行行为应结合当前代码核对。未附开源许可证；仓库作为个人项目管理，第三方内容的许可与来源见 `third-party/` 及对应资源目录。
