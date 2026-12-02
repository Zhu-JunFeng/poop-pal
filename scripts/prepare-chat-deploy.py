from pathlib import Path
import shutil
base=Path('output/chat-deploy/baseline');out=Path('output/chat-deploy/payload');out.mkdir(exist_ok=True)
for name in ['team-chat.ts','content-preflight.ts','notify.ts','moderation.ts','cards.ts']:shutil.copy2(Path('apps/api/src')/name,out/name)
current=Path('apps/api/src/api.ts').read_text();s=(base/'src/api.ts').read_text();s="import {TeamChat} from './team-chat';\nimport {homeCopy} from '@tongtong/shared';\n"+s
start=current.index('        const chat=new TeamChat()');end=current.index("        if (path === '/buddies/link'",start);insert=current[start:end];needle="        if (path === '/buddies/link'";s=s.replace(needle,insert+needle,1)
s=s.replace("const bucket = `limit:","const chatRead=method==='PUT'&&/^\\/teams\\/[^/]+\\/messages\\/read$/.test(path);\n            const bucket = `limit:").replace("${method === 'GET' ? 'r' : 'w'}", "${chatRead?'chat-read':method === 'GET' ? 'r' : 'w'}").replace("(method === 'GET' ? 60 : 20)","(chatRead?120:method === 'GET' ? 60 : 20)")
s=s.replace('                    if (mutable) {',"                    const chatMembership=path.match(/^\\/teams\\/([^/]+)\\/messages(?:\\/(read|prefs))?$/);\n                    if(chatMembership)await new TeamChat().member(tx,current.id,chatMembership[1]);\n                    if (mutable) {",1)
s=s.replace('                    if (mutable) {','                    if (mutable && !chatMembership) {',1).replace("if (mutable && path !== '/me/account'","if (mutable && !chatMembership && path !== '/me/account'",1)
s=s.replace("'rank_up', 'last_one'","'rank_up', 'last_one', 'team_chat'").replace('% 12;',"% (day<'2026-11-14'?12:homeCopy.fortunes.length);").replace('text: content.fortunes[i]','text: homeCopy.fortunes[i]');(out/'api.ts').write_text(s)
s=(base/'src/jobs.ts').read_text();s="import {TeamChat} from './team-chat';\n"+s;s=s.replace('await this.teams.closeBosses(tx,now);','await this.teams.closeBosses(tx,now);\n                await new TeamChat().maintenance(tx,this.notify,now);');current=Path('apps/api/src/jobs.ts').read_text();a=current.index('                const chatPayload=');b=current.index('                const claimed =',a);s=s.replace('                const claimed =',current[a:b]+'                const claimed =');s=s.replace('}).text);','}).text,chatPayload.teamId);');(out/'jobs.ts').write_text(s)
s=(base/'src/read-routes.ts').read_text().replace('routes.has(path)',"routes.has(path)||path==='/me/team-chat/unread'||/^\\/teams\\/[0-9a-f-]+\\/messages$/.test(path)");(out/'read-routes.ts').write_text(s)
shutil.copy2('apps/api/prisma/schema.prisma',out/'schema.prisma');shutil.copy2('apps/api/prisma/migrations/202611130025_team_chat/migration.sql',out/'migration.sql');shutil.copy2('packages/shared/src/home-copy-v2.json',out/'home-copy-v2.json')
(out/'index.js').write_text((base/'shared/index.js').read_text()+"\nmodule.exports.homeCopy=require('./home-copy-v2.json');\n")
(out/'index.d.ts').write_text((base/'shared/index.d.ts').read_text()+"\nexport const homeCopy:{version:string;fortunes:string[];interaction:string[]};\n")
shutil.copy2('apps/api/test/chat.ts',out/'chat.ts')
(out/'Dockerfile').write_text('''FROM tongtong-api:login-profile-20261113
USER root
COPY api.ts jobs.ts read-routes.ts team-chat.ts content-preflight.ts notify.ts moderation.ts cards.ts /app/apps/api/src/
COPY schema.prisma /app/apps/api/prisma/schema.prisma
COPY migration.sql /app/apps/api/prisma/migrations/202611130025_team_chat/migration.sql
COPY index.js index.d.ts home-copy-v2.json /app/packages/shared/src/
COPY chat.ts /app/apps/api/test/chat.ts
RUN cd /app && node apps/api/node_modules/prisma/build/index.js generate --schema apps/api/prisma/schema.prisma && node apps/api/node_modules/typescript/bin/tsc -p apps/api/tsconfig.json
USER 1000:1000
''')
