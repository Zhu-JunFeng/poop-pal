import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync,existsSync,unlinkSync} from 'node:fs';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
mkdirSync('apps/miniapp/shared',{recursive:true});
writeFileSync('apps/miniapp/shared/index.js',readFileSync('packages/shared/src/index.js','utf8').replace("require('./shape-variants-v1.json')","require('./shape-variants-v1')").replace("require('./content.json')","require('./content')").replace("require('./persona-v2.json')","require('./persona-v2')").replace("require('./home-copy-v2.json')","require('./home-copy-v2')"));
const content=JSON.parse(readFileSync('packages/shared/src/content.json','utf8'));
// Mini Program CommonJS supports JS modules, not JSON require. Ship only quiz content.
writeFileSync('apps/miniapp/shared/content.js','module.exports='+JSON.stringify({questions:content.questions,personas:content.personas})+';');
if(existsSync('apps/miniapp/shared/content.json'))unlinkSync('apps/miniapp/shared/content.json');

writeFileSync('apps/miniapp/shared/persona-v2.js','module.exports='+readFileSync('packages/shared/src/persona-v2.json','utf8')+';');

writeFileSync('apps/miniapp/shared/rewards-v1.js','module.exports='+readFileSync('packages/shared/src/rewards-v1.json','utf8')+';');

writeFileSync('apps/miniapp/shared/home-copy-v2.js','module.exports='+readFileSync('packages/shared/src/home-copy-v2.json','utf8')+';');

writeFileSync('apps/miniapp/shared/shape-variants-v1.js','module.exports='+readFileSync('packages/shared/src/shape-variants-v1.json','utf8')+';');
