// Local design sandbox: serves our native templates; no dependencies or database writes.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.wxml':'text/plain','.wxss':'text/plain','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  const input=decodeURIComponent(url.pathname);
  const relative=input==='/'?'design-preview/index.html':input.startsWith('/miniapp/')?'apps'+input:input.startsWith('/design-preview/')?input.slice(1):'';
  if(!relative){res.writeHead(404);return res.end();}
  const file=path.resolve(root,relative);
  if(!file.startsWith(path.join(root,'apps/miniapp')+path.sep)&&!file.startsWith(path.join(root,'design-preview')+path.sep)){res.writeHead(403);return res.end();}
  const body=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
 }catch{res.writeHead(404);res.end('Not found');}
});
server.listen(3200,'127.0.0.1',()=>console.log('通通原创 UI 设计预览: http://127.0.0.1:3200 — 示例数据，不写入数据库'));
