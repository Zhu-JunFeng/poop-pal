#!/bin/sh
# Execute on the deployment host. No credentials are printed or passed as CLI args.
set -eu
cd /opt/tongtong/current
compose() { docker compose --env-file /opt/tongtong/shared/images.env -f deploy/docker-compose.server.yml "$@"; }
case "${1:-status}" in
  status) compose ps ;;
  migrate) compose run --rm migrate ;;
  start)
    # The application also rejects missing credentials. Fail before creating a
    # restart loop and do not enable mock mode on an internet-facing host.
    if ! grep -Eq '^WX_SECRET=[A-Za-z0-9]{32}$' /opt/tongtong/shared/wechat.env; then
      echo 'API not started: configure the new WX_SECRET in shared/wechat.env (mode 600).' >&2
      exit 2
    fi
    compose --profile app up -d --wait api
    ;;
  stop) compose stop api ;;
  backup)
    umask 077
    mkdir -p /opt/tongtong/backups
    target="/opt/tongtong/backups/tongtong-$(date -u +%Y%m%dT%H%M%SZ)-$$.dump"
    trap 'rm -f "$target.partial"' EXIT
    compose exec -T postgres pg_dump -U tongtong -d tongtong --format=custom --no-owner --no-acl > "$target.partial"
    test -s "$target.partial"
    mv "$target.partial" "$target"
    sha256sum "$target" > "$target.sha256"
    echo "Backup created: $target"
    ;;
  *) echo 'Usage: server-control.sh status|migrate|start|stop|backup' >&2; exit 2 ;;
esac
