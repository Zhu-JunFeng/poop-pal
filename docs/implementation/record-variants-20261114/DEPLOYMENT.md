# 2026-11-14 部署记录

## 已完成

- 正式后端基于原运行镜像 `tongtong-api:direct-20261113` 增量构建，只加入造型字段、校验、公开裁剪及分享卡片字段。
- 当前镜像 `tongtong-api:record-variants-20261114`，SHA256 `621aed0c6545560de9471bf680882a4e589523c35baa837111976cb725bfca23`。
- 备份 `/opt/tongtong/backups/tongtong-20261114T084207Z-2950025.dump`。
- 迁移 `202611140026_record_shape_variant` 成功，仅新增可空字段，不回填历史，不运行种子。
- 容器 healthy；公网 `https://tongtong.zcn.world/api/v1/health` 返回 200，数据库及 Redis 均 ok。根路径 `/health` 不是本服务公网健康检查路径。
- 实际运行镜像中使用 Records 服务和真实 PostgreSQL 事务验证七种新增造型持久化、旧造型 null、时长 0、补记不计分。测试使用隔离临时账号，增长/队伍依赖为桩且跳过文本审核；事务全部回滚，不能代替真机完整流程。
- 小程序 1.0.10 已经官方 CLI 上传成功，包体 961679 字节；正式 AppID `wx1a2269f86744bbdf`。
- 客户端基于已上传 1.0.9，保留正式业务 API 与独立沙箱支付 API。沙箱服务未变更。
- 最终包 58 个 JavaScript 文件语法检查、36 个 WXML 官方模板编译通过；造型与支付保护相关回归通过。

## 交付物与待验证

- 发布目录：`output/miniapp-record-variants-release`；逐文件 SHA256 在该目录 `release.json`。
- 上传回执：`output/record-variants-deploy/upload-1.0.10.json`。
- 原生截图及此前完整本地测试见同目录 README。
- Mac 锁屏阻止后台 UI 操作，尚未核实 1.0.10 是否被选为体验版。解锁后检查「版本管理」，必要时将该开发版本设为体验版。
- 手机重新进入体验版，检查记录弹层「更多造型」、保存、历史、卡片、键盘状态。真机尚未验收。
- 未提交审核、未正式发布。

## 回滚

保留新增 nullable 字段即可兼容旧后端，不执行删除列或历史数据恢复。

```sh
cd /opt/tongtong/current
cp /opt/tongtong/releases/record-variants-20261114/images.env.before /opt/tongtong/shared/images.env
docker compose --env-file /opt/tongtong/shared/images.env -f deploy/docker-compose.server.yml up -d --no-deps api
curl -fsS https://tongtong.zcn.world/api/v1/health
```

客户端回滚需在微信后台选择之前的体验版本；保留的 1.0.9 目录未覆盖。
