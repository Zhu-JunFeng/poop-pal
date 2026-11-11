import {PrismaClient} from '@prisma/client';import {z} from 'zod';
const db=new PrismaClient();
async function main(){const [userId,role]=process.argv.slice(2);z.string().uuid().parse(userId);z.enum(['reviewer','admin','revoke']).parse(role);const u=await db.user.findUniqueOrThrow({where:{id:userId}});if(u.deletedAt)throw Error('Deleted account cannot operate');await db.$transaction(async tx=>{if(role==='revoke')await tx.operator.deleteMany({where:{userId}});else await tx.operator.upsert({where:{userId},create:{userId,role},update:{role}});await tx.auditLog.create({data:{actor:'server-cli',action:'operator.role',targetId:userId,detail:{role}}});});console.log({userId,role,updated:true});}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.$disconnect());
