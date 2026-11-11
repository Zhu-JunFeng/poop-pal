import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync,existsSync,unlinkSync} from 'node:fs';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
mkdirSync('apps/miniapp/shared',{recursive:true});
writeFileSync('apps/miniapp/shared/index.js',readFileSync('packages/shared/src/index.js','utf8').replace("require('./content.json')","require('./content')"));
const content=JSON.parse(readFileSync('packages/shared/src/content.json','utf8'));
// Mini Program CommonJS supports JS modules, not JSON require. Ship only quiz content.
writeFileSync('apps/miniapp/shared/content.js','module.exports='+JSON.stringify({questions:content.questions,personas:content.personas})+';');
if(existsSync('apps/miniapp/shared/content.json'))unlinkSync('apps/miniapp/shared/content.json');
