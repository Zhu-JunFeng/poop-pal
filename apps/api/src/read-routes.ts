// These handlers only read domain state. Lazy settlement/fortune/collection routes remain serialized.
const routes=new Set(['/me','/records','/records/today','/me/timer','/me/reports','/me/reports/personal','/payments/catalog','/payments/orders','/ops/me','/ops/cases','/ops/products','/ops/orders','/ops/tasks','/ops/health','/notify/history','/notify/templates','/persona/result','/persona/v2/result']);
export const independentRead=(method:string,path:string)=>method==='GET'&&(routes.has(path)||/^\/me\/reports\/personal\/[0-9a-f-]+$/.test(path));
