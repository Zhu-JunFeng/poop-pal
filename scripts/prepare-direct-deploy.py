from pathlib import Path
import shutil
base=Path('output/direct-deploy/baseline');out=Path('output/direct-deploy/payload');out.mkdir(exist_ok=True)
cur=Path('apps/api/src')
for name in ['direct-chat.ts','profile.ts','notify.ts','moderation.ts','content-preflight.ts','team-chat.ts']:
 shutil.copy2(cur/name,out/name)
s=(base/'src/api.ts').read_text();current=(cur/'api.ts').read_text()
s="import {DirectChat} from './direct-chat';\n"+s
s=s.replace('profileAvatar,profileUpdate}', 'profileAvatar,profileUpdate,profileComplete}').replace('id: u.id, avatar:','id: u.id, profileComplete:profileComplete(u), avatar:')
a=current.index('    claims(token:');b=current.index("    @All('*')",a)
a0=s.index('    async auth(');b0=s.index("    @All('*')",a0)
s=s[:a0]+current[a:b].replace('this.jwtKey','config.JWT_SECRET')+s[b0:]
a=current.index('                    const directOpen=');b=current.index('                        const cached',a)
a0=s.index('                    const chatMembership=');b0=s.index('                        const cached',a0)
s=s[:a0]+current[a:b]+s[b0:]
s=s.replace("if (mutable && !chatMembership && path", "if (mutable && !chatMembership && !directOpen && path")
a=current.index('        const direct=new DirectChat()');b=current.index('        const chat=new TeamChat()',a)
s=s.replace('        const chat=new TeamChat()',current[a:b]+'        const chat=new TeamChat()',1)
a=current.index('            const update=profileUpdate(');b=current.index("        if (['/me/records'",a)
a0=s.index('            return safeUser(await tx.user.update({ where: { id: u.id }, data: profileUpdate');b0=s.index("        if (['/me/records'",a0)
s=s[:a0]+current[a:b]+s[b0:]
s=s.replace("'last_one', 'team_chat'", "'last_one', 'team_chat', 'direct_chat'")
old="const chatRead=method==='PUT'&&/^\\/teams\\/[^/]+\\/messages\\/read$/.test(path);"
new="const chatRead=method==='PUT'&&(/^\\/teams\\/[^/]+\\/messages\\/read$/.test(path)||/^\\/direct-chats\\/[^/]+\\/read$/.test(path));"
assert old in s;s=s.replace(old,new);(out/'api.ts').write_text(s)
# Keep the workspace implementation consistent with the deployed read-poll limit fix.
p=cur/'api.ts';s2=p.read_text();p.write_text(s2.replace(old,new))
s=(base/'src/teams.ts').read_text();s="import {profileAvatar} from './profile';\n"+s;s=s.replace('members.push({ userId: u.id, nickname:', 'members.push({ userId: u.id, avatar:profileAvatar(u.settings), nickname:');(out/'teams.ts').write_text(s)
s=(base/'src/read-routes.ts').read_text().replace('routes.has(path)',"routes.has(path)||path==='/me/direct-chat/unread'||/^\\/direct-chats\\/[0-9a-f-]+\\/messages$/.test(path)");(out/'read-routes.ts').write_text(s)
s=(base/'src/jobs.ts').read_text();s="import {DirectChat} from './direct-chat';\n"+s;s=s.replace('await new TeamChat().maintenance(tx,this.notify,now);','await new TeamChat().maintenance(tx,this.notify,now);\n                await new DirectChat().maintenance(tx,this.notify,now);')
s=s.replace('as {teamId?:string;memberId?', 'as {chatId?:string;teamId?:string;memberId?');line=next(l for l in (cur/'jobs.ts').read_text().splitlines() if "if(n.template==='direct_chat'" in l);s=s.replace('                const claimed =',line+'\n                const claimed =',1).replace('}).text,chatPayload.teamId);','}).text,chatPayload.teamId,chatPayload.chatId);');(out/'jobs.ts').write_text(s)
shutil.copy2('apps/api/prisma/schema.prisma',out/'schema.prisma');shutil.copy2('apps/api/prisma/migrations/20261113153000_direct_chat/migration.sql',out/'migration.sql');shutil.copy2('apps/api/test/direct-chat.ts',out/'direct-chat-test.ts')
(out/'Dockerfile').write_text('''FROM tongtong-api:chat-20261113
USER root
COPY *.ts /tmp/direct-src/
RUN cp /tmp/direct-src/direct-chat-test.ts /app/apps/api/test/direct-chat.ts && rm /tmp/direct-src/direct-chat-test.ts && cp /tmp/direct-src/*.ts /app/apps/api/src/
COPY schema.prisma /app/apps/api/prisma/schema.prisma
COPY migration.sql /app/apps/api/prisma/migrations/20261113153000_direct_chat/migration.sql
RUN cd /app && node apps/api/node_modules/prisma/build/index.js generate --schema apps/api/prisma/schema.prisma && node apps/api/node_modules/typescript/bin/tsc -p apps/api/tsconfig.json
USER 1000:1000
''')
