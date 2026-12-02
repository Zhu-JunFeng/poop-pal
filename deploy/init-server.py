#!/usr/bin/env python3
"""First-install configuration; existing credentials are never overwritten."""
import os
import re
import secrets
from pathlib import Path

root = Path('/opt/tongtong/shared')
root.mkdir(mode=0o700, parents=True, exist_ok=True)
os.chmod(root, 0o700)


def create(name, content):
    try:
        descriptor = os.open(root / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return
    with os.fdopen(descriptor, 'w') as output:
        output.write(content)


create('postgres.env', 'POSTGRES_USER=tongtong\nPOSTGRES_DB=tongtong\nPOSTGRES_PASSWORD=' + secrets.token_hex(32) + '\n')
postgres = dict(line.split('=', 1) for line in (root / 'postgres.env').read_text().splitlines() if '=' in line)
password = postgres.get('POSTGRES_PASSWORD', '')
if not re.fullmatch('[a-f0-9]{64}', password):
    raise SystemExit('Existing database configuration requires manual review; no values were logged.')
create('app.env', '\n'.join([
    'APP_ENV=prod', 'WX_MOCK=false', 'WX_APPID=wx1a2269f86744bbdf',
    'DATABASE_URL=postgresql://tongtong:' + password + '@postgres:5432/tongtong?schema=public',
    'REDIS_URL=redis://redis:6379/0', 'JWT_SECRET=' + secrets.token_hex(48),
    'PAYMENT_ENABLED=false', 'PAYMENT_CONTRACT_VERIFIED=false',
    'WX_NOTIFY_TEMPLATES={}', '',
]))
create('wechat.env', '# Configure the new AppSecret here; keep this file mode 600.\nWX_SECRET=\n')
create('images.env', 'TONGTONG_IMAGE=tongtong-api:20261112-01\nPOSTGRES_IMAGE=postgres:16-alpine\nREDIS_IMAGE=redis:7-alpine\n')
for name in ['app.env', 'postgres.env', 'wechat.env', 'images.env']:
    os.chmod(root / name, 0o600)
print('Server configuration prepared; existing credentials preserved; values omitted.')
