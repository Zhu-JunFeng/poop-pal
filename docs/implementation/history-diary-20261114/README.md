# 历史日记页 · 2026-11-14

首页“全部”仍进入历史页。改为月历与当天日记：支持切月、月份选择、回到今天、选择日期、当天分页、补记和查看回应。沿用原创形态图标与浅深主题。

## 数据约定

仅调整历史查询与展示，不回填、不修改历史记录，不改变 04:00 竞技切日。日记按原始 ts 的 Asia/Shanghai 自然日期归档；凌晨记录显示在实际发生日期。缺失感受/时长/地点不展示，0 秒保留。仅返回当前账号记录。

- GET /api/v1/records/calendar?month=YYYY-MM：days 中含 date、count、backfill。
- GET /api/v1/records?date=YYYY-MM-DD&limit=50&cursor=UUID：当天 items、nextCursor、count、counted、backfill。
- 未传 date 时保持旧查询语义；同时更新加速查询与事务查询分支。

不需要数据库迁移。回滚时恢复历史页面及上述查询改动即可，数据不需恢复。新客户端需先部署支持日期参数的后端。

## 验证证据

- pnpm lint / pnpm build 通过。
- pnpm test：23 suites、136 Jest tests；24 个 Node 回归通过（其中4个日记测试）。
- 官方 WXML 编译：36 templates 通过。
- scripts/history-diary-integration.mjs：现有本机 PostgreSQL/Redis，独立测试账号。午夜补记、跨日期筛选、日历聚合、分页无重复、时长0、账号隔离、非法日期与未登录验证通过。测试数据仅写入新建本机测试账号。
- scripts/history-diary-native.mjs：隔离微信原生模拟器 390 宽度，浅/深主题，月历与详情各一张。为明确的 UI 测试样本，不是生产记录。
- 截图：390-light-calendar.png、390-light-entries.png、390-dark-calendar.png、390-dark-entries.png。
- 示例预览：http://localhost:3200/?page=history （示例数据）。

375 原生截图、真机键盘与触控验证尚未完成。本轮未部署正式后端、未上传体验版、未提审。

## 软萌手账 UI 更新

本次仅修改前端结构、主题色和日期标题，未修改接口、历史归档或计分规则。奶油纸面月历采用自然行数、原创便便印章和次数，选中日期增加勾选标识，今天保留细描边；标题与底部提示收紧。

- lint、build、完整 test、官方原生模板编译通过；新增后日记专项回归 6/6 通过，覆盖四至六行、闰日、跨年日期标题、未来日期和请求失败。
- 已补齐 375/390 浅深主题原生截图：各自的 light/dark-calendar.png 和 light/dark-entries.png。取代上文“375 尚未完成”的状态。
- scripts/history-calendar-states.mjs 原生检查通过；375-4-rows-empty.png、375-5-rows-empty.png、375-6-rows-empty.png、375-large-count-error.png 为月份、空态、大次数及失败截图。
- 截图使用隔离模拟器测试样本。真机触控仍待验证；未部署后端或上传体验版。
- 本地示例预览 http://127.0.0.1:3200/?page=history 已验证 HTTP 200。
