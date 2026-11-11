export class BizError extends Error {
    constructor(public status: number, public code: number, message: string, public subCode?: string) { super(message); }
}
export const notFound = () => new BizError(404, 3001, '内容不存在');
export function ensure(value: unknown, message = '操作不可用', subCode?: string): asserts value { if (!value)
    throw new BizError(409, 3002, message, subCode); }
