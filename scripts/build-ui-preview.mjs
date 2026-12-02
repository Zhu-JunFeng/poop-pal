// Publish only the handwritten preview and its public visual dependencies.
// API source, native business controllers and environment configuration stay out.
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const output=path.join(root,'output/public-preview');
await fs.rm(output,{recursive:true,force:true});
await fs.mkdir(path.join(output,'design-preview'),{recursive:true});
await fs.copyFile(path.join(root,'design-preview/index.html'),path.join(output,'index.html'));
await fs.copyFile(path.join(root,'design-preview/preview.js'),path.join(output,'design-preview/preview.js'));
const scripts=new Set(['utils/icons.js','shared/content.js','shared/persona-v2.js','shared/index.js','shared/rewards-v1.js']);
let count=2;
async function copy(directory,relative=''){
 for(const entry of await fs.readdir(directory,{withFileTypes:true})){
  const name=path.posix.join(relative,entry.name),source=path.join(directory,entry.name);
  if(entry.isDirectory()){await copy(source,name);continue;}
  if(!entry.isFile()||!(/\.(wxml|wxss|svg|png|jpg|webp)$/.test(name)||scripts.has(name)))continue;
  const target=path.join(output,'miniapp',name);
  await fs.mkdir(path.dirname(target),{recursive:true});await fs.copyFile(source,target);count++;
 }
}
await copy(path.join(root,'apps/miniapp'));
console.log(`Public preview built: ${count} files; example data only; no API or environment configuration.`);
