import fs from 'node:fs';import shapes from '../apps/miniapp/utils/shapes.js';
const dir='apps/miniapp/assets/collection';fs.mkdirSync(dir,{recursive:true});
for(let shape=1;shape<=7;shape++)for(let variant=0;variant<=2;variant++){
 const flower='<g stroke="#82583F" stroke-width="1.5"><circle cx="91" cy="19" r="7" fill="#F3B8C7"/><circle cx="99" cy="27" r="7" fill="#F3B8C7"/><circle cx="91" cy="35" r="7" fill="#F3B8C7"/><circle cx="83" cy="27" r="7" fill="#F3B8C7"/><circle cx="91" cy="27" r="5" fill="#F8E69A"/></g>';
 const star='<path d="M90 9 L95 21 L108 22 L98 30 L101 43 L90 36 L79 43 L82 30 L72 22 L85 21 Z" fill="#F8E69A" stroke="#82583F" stroke-width="2" stroke-linejoin="round"/>';
 const svg=shapes.shapeSvg(shape).replace('</svg>',(variant===1?flower:variant===2?star:'')+'</svg>');fs.writeFileSync(`${dir}/shape-${shape}-${variant}.svg`,svg);
}
