import {Prisma} from '@prisma/client';
// Identifiers come exclusively from the generated schema, never from request input.
const scalarFields=new Map(Prisma.dmmf.datamodel.models.map(m=>[m.name,m.fields.filter(f=>f.kind!=='object')]));
const fields=(name:string)=>scalarFields.get(name)!;
const quoted=(name:string)=>'"'+name.replace(/"/g,'""')+'"';
export const modelJson=(name:string,alias:string)=>Prisma.raw('jsonb_build_object('+fields(name).map(f=>"'"+f.name+"',"+quoted(alias)+'.'+quoted(f.dbName||f.name)).join(',')+')');
export function decode<T>(name:string,value:Record<string,unknown>):T{
 const result={...value};
 for(const f of fields(name))if(result[f.name]!==null&&result[f.name]!==undefined){
  if(f.type==='DateTime')result[f.name]=new Date(String(result[f.name]));
  if(f.type==='Decimal')result[f.name]=new Prisma.Decimal(String(result[f.name]));
 }
 return result as T;
}
