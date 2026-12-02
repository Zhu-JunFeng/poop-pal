# 通通派对域名与 HTTPS 配置记录

验证日期：2026-11-11。此记录仅证明域名和 HTTPS 基础设施完成，不代表后端或小程序上线。

## 已配置

- 阿里云 DNS：`tongtong.zcn.world`，A 记录 `8.153.176.48`，默认线路，TTL 10 分钟。
- 原有 `@`、`www`、`shijian`、`keyflow` 解析保留；未新增 `api` 解析。
- 服务器：Alibaba Cloud Linux 3，Nginx 已启用并运行。
- Nginx 配置：`/etc/nginx/conf.d/tongtong.conf`；仓库副本：`deploy/nginx/tongtong.conf`。
- HTTP 跳转 HTTPS；ACME 验证目录 `/var/www/tongtong-acme` 保留 HTTP 访问。
- API 反向代理：`/api/v1/` → `http://127.0.0.1:3100`。
- Let's Encrypt 证书目录：`/etc/letsencrypt/live/tongtong.zcn.world/`，当前证书到期时间 2027-02-09 13:46:36 UTC。
- `certbot-renew.timer` 已确认 enabled、active；部署钩子 `/etc/letsencrypt/renewal-hooks/deploy/tongtong-nginx.sh` 在续期后执行 Nginx 校验和 reload。

## 验证结果

- DNS：服务器 `getent ahostsv4 tongtong.zcn.world` 返回 `8.153.176.48`。
- `nginx -t` 通过。
- 外部 HTTPS 请求（未跳过证书校验，使用 `--resolve` 指定该服务器）验证证书链成功。
- HTTP 根路径返回 308，跳转至 `https://tongtong.zcn.world/`。
- `/api/v1/health` 返回 503、`backend_unavailable`：后端尚未部署，这是当前预期状态，不是健康检查通过。
- `certbot renew --dry-run` 成功。
- 自动续期计时器已启用，检查时下次执行时间为 2026-11-12 09:00:19 CST。

复核命令：

```sh
curl -i https://tongtong.zcn.world/api/v1/health
curl -I http://tongtong.zcn.world/
# 以下在服务器执行
nginx -t
systemctl status certbot-renew.timer --no-pager
certbot renew --dry-run
```

## 后续接入

- 微信后台 request 合法域名填写 `https://tongtong.zcn.world`，不带 `/api/v1`。
- 应用 API 基地址使用 `https://tongtong.zcn.world/api/v1`。
- 微信后台配置尚未执行；后端、数据库、Redis 尚未部署。
- 正式环境需配置正式 AppID 对应的新 AppSecret，禁止复用已暴露的旧密钥；密钥不写入此记录。
- 当前本地客户端配置未切换，待正式后端验证通过后再切换。

## 回退与维护

- 本次为新增子域名，不涉及原站点切换。撤销时仅删除 `tongtong` DNS 记录并移除此专属 Nginx 配置，再校验和 reload，保留其他站点。
- HTTP 引导配置备份在 `/etc/nginx/conf.d/tongtong.conf.before-https`，仅供诊断，不应作为正式 HTTPS 回退目标。
- ACME 80 端口验证路径需要保持可达；证书文件和私钥仅保留在服务器。
- 本次未修改云安全组、系统防火墙和 SELinux 设置。
