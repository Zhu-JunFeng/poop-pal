import {Prisma} from '@prisma/client';
// The shared barrier excludes membership/deletion/settlement transitions.
// Lock every affected member in UUID order before teams: relay may award teammate achievements.
export async function lockRecord(tx:Prisma.TransactionClient,userId:string){
 await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(734822)`;
 const mine=await tx.teamMember.findMany({where:{userId,leftAt:null},select:{teamId:true}});
 const teamIds=mine.map(x=>x.teamId).sort();
 const members=await tx.teamMember.findMany({where:{teamId:{in:teamIds},leftAt:null},select:{userId:true}});
 const users=[...new Set([userId,...members.map(x=>x.userId)])].sort();
 await tx.$queryRaw(Prisma.sql`SELECT id FROM "user" WHERE id IN (${Prisma.join(users.map(x=>Prisma.sql`${x}::uuid`))}) ORDER BY id FOR UPDATE`);
 if(teamIds.length)await tx.$queryRaw(Prisma.sql`SELECT id FROM team WHERE id IN (${Prisma.join(teamIds.map(x=>Prisma.sql`${x}::uuid`))}) ORDER BY id FOR UPDATE`);
}
