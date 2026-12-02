import { SHAPES, SHAPE_VARIANTS, shapeLook, RARITY } from '@tongtong/shared';
import {recordDto} from '../src/validation';
describe('record visual variants v1',()=>{
 test('seven extra looks preserve base ids and rarity',()=>{expect(SHAPES).toHaveLength(7);expect(SHAPE_VARIANTS).toHaveLength(7);expect(new Set(SHAPE_VARIANTS.map(v=>v.id)).size).toBe(7);SHAPE_VARIANTS.forEach(v=>{expect(recordDto.parse({shape:v.shape,shapeVariant:v.id}).shape).toBe(v.shape);expect(shapeLook(v.shape,v.id).name).toBe(v.name);expect(RARITY[v.shape-1]).toBeDefined();expect(()=>recordDto.parse({shape:v.shape%7+1,shapeVariant:v.id})).toThrow();});});
 test('legacy missing and null values remain original; zero duration survives',()=>{for(let shape=1;shape<=7;shape++){expect(recordDto.parse({shape,durationS:0}).durationS).toBe(0);expect(recordDto.parse({shape,shapeVariant:null}).shapeVariant).toBeNull();expect(shapeLook(shape,null)).toEqual(SHAPES[shape-1]);expect(shapeLook(shape)).toEqual(SHAPES[shape-1]);}expect(()=>recordDto.parse({shape:1,shapeVariant:'unknown'})).toThrow();});
});
