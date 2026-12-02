from pathlib import Path
import shutil,json
base=Path('output/record-variants-deploy/baseline');out=Path('output/record-variants-deploy/payload');out.mkdir(exist_ok=True)
for name in ['records.ts','cards.ts']:
 s=(base/'src'/name).read_text()
 if name=='records.ts':
  s=s.replace('shape: data.shape,','shape: data.shape, shapeVariant: data.shapeVariant ?? null,').replace('shape: record.shape,','shape: record.shape, shapeVariant: record.shapeVariant,')
 else:s=s.replace('shape: r.shape, stats:','shape: r.shape, shapeVariant: r.shapeVariant, stats:')
 (out/name).write_text(s)
for src,dst in [('apps/api/src/validation.ts','validation.ts'),('apps/api/prisma/schema.prisma','schema.prisma'),('apps/api/prisma/migrations/202611140026_record_shape_variant/migration.sql','migration.sql'),('packages/shared/src/shape-variants-v1.json','shape-variants-v1.json')]:shutil.copy2(src,out/dst)
for ext in ['js','d.ts']:
 current=Path('packages/shared/src/index.'+ext).read_text();needle='const SHAPE_VARIANTS =' if ext=='js' else 'export const SHAPE_VARIANTS:'
 (out/('index.'+ext)).write_text((base/('shared/index.'+ext)).read_text()+'\n'+current[current.index(needle):])
(out/'Dockerfile').write_text('''FROM tongtong-api:direct-20261113
USER root
COPY records.ts cards.ts validation.ts /app/apps/api/src/
COPY schema.prisma /app/apps/api/prisma/schema.prisma
COPY migration.sql /app/apps/api/prisma/migrations/202611140026_record_shape_variant/migration.sql
COPY index.js index.d.ts shape-variants-v1.json /app/packages/shared/src/
RUN cd /app && node apps/api/node_modules/prisma/build/index.js generate --schema apps/api/prisma/schema.prisma && node apps/api/node_modules/typescript/bin/tsc -p apps/api/tsconfig.json
USER 1000:1000
''')
# Native release: preserve 1.0.9 payment sandbox and all unrelated code.
d=Path('output/miniapp-record-variants-release');shutil.copytree('output/miniapp-payment-sandbox',d,dirs_exist_ok=True);m=d/'miniapp'
for sub in ['components/record-sheet','assets/shapes'] :shutil.copytree(Path('apps/miniapp')/sub,m/sub,dirs_exist_ok=True)
for sub in ['utils/shapes.js','shared/shape-variants-v1.js']:shutil.copy2(Path('apps/miniapp')/sub,m/sub)
shared=(m/'shared/index.js').read_text()
current=Path('apps/miniapp/shared/index.js').read_text()
(m/'shared/index.js').write_text(shared+'\n'+current[current.index('const SHAPE_VARIANTS ='):])
for page in ['home','history','result','buddies']:
 p=m/'pages'/page/'index.js';s=p.read_text().replace('SHAPES }','SHAPES, shapeLook }').replace('{SHAPES}', '{SHAPES, shapeLook}')
 for var in ['r','x','result.record']:
  s=s.replace('SHAPES['+var+'.shape - 1]', 'shapeLook('+var+'.shape, '+var+'.shapeVariant)').replace('SHAPES['+var+'.shape-1]', 'shapeLook('+var+'.shape, '+var+'.shapeVariant)')
 p.write_text(s)
p=m/'utils/canvas.js';s=p.read_text();s="const {shapeLook}=require('../shared/index');\n"+s;s=s.replace('drawShape(ctx, p.shape)', 'drawShape(ctx, shapeLook(p.shape,p.shapeVariant).artId || p.shape)');p.write_text(s)
manifest=json.loads((d/'release.json').read_text());manifest.update(version='1.0.10',base='1.0.9',status='prepared');manifest.pop('files',None);(d/'release.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
