import { SHAPE_VARIANTS } from '@tongtong/shared';
import { z } from 'zod';
export const uuid = z.string().uuid();
export const recordDto = z.object({ timerId: uuid.optional(), ts: z.string().datetime({ offset: true }).optional(), shape: z.number().int().min(1).max(7), shapeVariant: z.string().max(32).nullish(), feeling: z.number().int().min(1).max(5).nullish(), durationS: z.number().int().min(0).max(1800).nullish(), placeTag: z.enum(['office', 'home', 'school', 'other', 'travel', 'cinema', 'outdoor', 'family', 'gym', 'hotel']).nullish(), note: z.string().trim().max(40).nullish() }).strict().refine(d => d.shapeVariant == null || SHAPE_VARIANTS.some(v => v.id === d.shapeVariant && v.shape === d.shape), {message: '造型与基础形态不匹配', path: ['shapeVariant']});
export const settingsDto = z.object({ visibility: z.enum(['self', 'team', 'circle']).optional(), noteVisible: z.boolean().optional(), sound: z.boolean().optional(), theme: z.enum(['light', 'dark']).optional(), lastOneNotify: z.boolean().optional(), showInHall: z.boolean().optional() }).strict();
export const teamDto = z.object({ name: z.string().trim().min(2).max(12), type: z.enum(['pal', 'couple']), requireApproval: z.boolean().optional() }).strict();
export const codeDto = z.object({ code: z.string().regex(/^[A-Z0-9]{6}$/) }).strict();
