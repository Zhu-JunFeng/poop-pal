import { PrismaClient } from '@prisma/client';
import { content, weekKeyOf, dayKeyOf } from '@tongtong/shared';
const db = new PrismaClient();
async function main() {
    for (const a of content.achievements)
        await db.achievement.upsert({ where: { code: a.code }, create: a, update: a });
    await db.config.upsert({ where: { key: 'seasonAnchor' }, create: { key: 'seasonAnchor', value: weekKeyOf(dayKeyOf(new Date())) }, update: {} });
    for (const [key, value] of Object.entries({ BOOST_MULTIPLIER: 1.15, FINAL_MULTIPLIER: 1.3, TIER_SOFT_RESET: .3, HALL_SNAPSHOT_MIN: 5 }))
        await db.config.upsert({ where: { key }, create: { key, value }, update: {} });
    for(const p of (require('@tongtong/shared/src/products-v1.json').items as Array<{id:string;name:string;type:string;priceFen:number}>))await db.product.upsert({where:{id:p.id},create:{id:p.id,name:p.name,type:p.type,priceFen:p.priceFen,active:false},update:{}});
    if (process.env.APP_ENV === 'local') {
        for (let i = 1; i <= 3; i++)
            await db.user.upsert({ where: { openid: `local:demo${i}` }, create: { openid: `local:demo${i}`, inviteCode: `DEMO0${i}`, nickname: `蹲友${i}` }, update: {} });
    }
}
main().finally(() => db.$disconnect());
