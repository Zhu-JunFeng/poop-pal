import os
import secrets
from pathlib import Path

root = Path('/opt/tongtong/development')
root.mkdir(mode=0o700, parents=True, exist_ok=True)
os.chmod(root, 0o700)

def create(name, text):
    try:
        fd = os.open(root / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return
    with os.fdopen(fd, 'w') as output:
        output.write(text)

create('postgres.env', 'POSTGRES_USER=tongtong_demo\nPOSTGRES_DB=tongtong_demo\nPOSTGRES_PASSWORD=' + secrets.token_hex(32) + '\n')
values = dict(line.split('=', 1) for line in (root / 'postgres.env').read_text().splitlines() if '=' in line)
create('app.env', '\n'.join([
    'APP_ENV=local', 'WX_MOCK=true', 'WX_APPID=wx1a2269f86744bbdf',
    'DATABASE_URL=postgresql://tongtong_demo:' + values['POSTGRES_PASSWORD'] + '@postgres:5432/tongtong_demo?schema=public',
    'REDIS_URL=redis://redis:6379/0', 'JWT_SECRET=' + secrets.token_hex(48),
    'PAYMENT_ENABLED=false', 'PAYMENT_CONTRACT_VERIFIED=false', '',
]))
for name in ['postgres.env', 'app.env']:
    os.chmod(root / name, 0o600)
print('Independent development configuration created; existing credentials preserved.')
