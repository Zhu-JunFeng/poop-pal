import { z } from 'zod';
export const config = z.object({
    APP_ENV: z.enum(['local', 'staging', 'prod']).default('local'), PORT: z.coerce.number().default(3100), LISTEN_HOST: z.string().default('127.0.0.1'),
    DATABASE_URL: z.string().min(1), REDIS_URL: z.string().min(1), JWT_SECRET: z.string().min(32),
    WX_MOCK: z.enum(['true', 'false']).default('false'), WX_APPID: z.string().optional(), WX_SECRET: z.string().optional(),
    // Explicit deployment date; unset keeps legacy signs. Never derive from process start.
    FORTUNE_V1_ACTIVATE_AT: z.string().datetime({offset:true}).regex(/^\d{4}-\d{2}-\d{2}T00:00:00\+08:00$/).optional(),
    WX_CODE_VERSION: z.enum(['release', 'trial', 'develop']).optional(),
    DAY_CUTOFF_HOUR: z.coerce.number().int().min(0).max(23).default(4), MAX_COUNTED_PER_DAY: z.coerce.number().int().positive().default(3), MIN_RECORD_INTERVAL_SEC: z.coerce.number().int().positive().default(180)
}).parse(process.env);
if (config.WX_MOCK === 'true' && config.APP_ENV !== 'local')
    throw Error('Mock WeChat is local-only');
if (config.WX_MOCK !== 'true' && (!config.WX_APPID || !config.WX_SECRET))
    throw Error('WeChat credentials required');
