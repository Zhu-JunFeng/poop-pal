// Format using the already-installed TypeScript syntax printer (no extra dependency).
import ts from '../apps/api/node_modules/typescript/lib/typescript.js';
import fs from 'node:fs';
import path from 'node:path';
const printer=ts.createPrinter({newLine:ts.NewLineKind.LineFeed});
function walk(dir){for(const entry of fs.readdirSync(dir)){const p=path.join(dir,entry);if(fs.statSync(p).isDirectory())walk(p);else if(/\.(ts|js)$/.test(p)){const source=ts.createSourceFile(p,fs.readFileSync(p,'utf8'),ts.ScriptTarget.Latest,true,p.endsWith('.ts')?ts.ScriptKind.TS:ts.ScriptKind.JS);if(source.parseDiagnostics.length)throw Error('Parse errors in '+p);fs.writeFileSync(p,printer.printFile(source));}}}
for(const dir of ['apps/api/src','apps/api/test','apps/api/prisma','apps/miniapp/pages','apps/miniapp/utils','apps/miniapp/components','apps/miniapp/custom-tab-bar'])walk(dir);
