# 今日合并发布 1.0.12

- 原生包：output/miniapp-today-release，上传成功，972717 字节；体验版设置由用户确认完成。
- 包含：记录选项扩展及弹层间距、Mac 支付平台提示、成员今日次数与最近时间、图标私聊按钮、历史日记与软萌手账月历。
- 后端：tongtong-api:today-20261114，镜像 SHA256 a484548250f210057e3c9a3158fe6d3eccc9c0f3e87d73c209e7a00d7f4338e5。
- 仅更新业务 API；支付沙箱服务保留原镜像。无数据库迁移或历史回填。
- lint、test、build 通过；官方 WXML 编译通过 36 个模板。
- 公网健康检查：数据库、Redis 正常，prod。
- 真实数据库核对：月份总数、选定日期总数、7 名成员的今日次数和最近时间均与接口相符；自身/仅自己可见规则按服务端裁剪。
- 支付保留沙箱；未提交审核或正式公开发布。手机效果和真实支付不由以上检查代替。

## 回滚
恢复 /opt/tongtong/releases/history-calendar-20261114/images.env.before-today 到 /opt/tongtong/shared/images.env，使用现有 compose --profile app up -d --no-deps api；上一镜像 tongtong-api:record-variants-20261114。前端可重新上传保留的 1.0.10 发布目录。不要执行迁移或种子脚本。
