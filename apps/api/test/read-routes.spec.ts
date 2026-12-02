import {independentRead} from '../src/read-routes';
test('only audited reads bypass the settlement writer lock',()=>{
 expect(independentRead('GET','/records')).toBe(true);
 expect(independentRead('GET','/me')).toBe(true);
 for(const path of ['/games/collection','/daily/fortune','/games/board/x'])expect(independentRead('GET',path)).toBe(false);
 expect(independentRead('POST','/records')).toBe(false);
 expect(independentRead('DELETE','/me')).toBe(false);
});
test('membership list can read a consistent snapshot without holding the global write barrier',()=>{
 expect(independentRead('GET','/teams/mine')).toBe(true);
 expect(independentRead('POST','/teams/mine')).toBe(false);
 // These lazy handlers can settle or update state and still require serialization.
 expect(independentRead('GET','/hall/overview')).toBe(true);
 expect(independentRead('GET','/teams/11111111-1111-4111-8111-111111111111')).toBe(false);
});
