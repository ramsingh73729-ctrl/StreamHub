import { z } from 'zod';
const envSchema = z.object({
  NODE_ENV: z.enum(['development','test','production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  APP_ORIGIN: z.string().url(),
  ACCESS_TOKEN_SECRET: z.string().min(32),
  MAIL_TRANSPORT: z.enum(['smtp','brevo','mailjet']).default('smtp'),
  BREVO_API_KEY: z.string().trim().min(20).optional(),
  MAILJET_API_KEY: z.string().trim().min(1).optional(),
  MAILJET_API_SECRET: z.string().trim().min(1).optional(),
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_SECURE: z.enum(['true','false']).default('false').transform(x=>x==='true'),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  SMTP_FROM: z.string().email(),
  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  API_ORIGIN: z.string().url().default('http://localhost:3000'),
  S3_ENDPOINT: z.string().url(),
  S3_PUBLIC_ENDPOINT: z.string().url(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(3).max(63),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(16),
  S3_FORCE_PATH_STYLE: z.enum(['true','false']).default('true').transform(x=>x==='true'),
  S3_VERIFY_PARTS_FROM_OBJECT: z.enum(['true','false']).default('false').transform(x=>x==='true'),
  UPLOAD_MAX_BYTES: z.coerce.number().int().min(1_048_576).max(5_000_000_000).default(200_000_000),
  UPLOAD_PART_SIZE: z.coerce.number().int().min(5_242_880).max(5_000_000_000).default(8_388_608),
  UPLOAD_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(600),
  UPLOAD_SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
});
export type AppConfig = z.infer<typeof envSchema>;
export function parseConfig(input: NodeJS.ProcessEnv): AppConfig {
  const result=envSchema.safeParse(input);
  if (!result.success) throw new Error(`Invalid configuration: ${result.error.issues.map(x=>x.path.join('.')+': '+x.message).join('; ')}`);
  const config = result.data;
  if (config.MAIL_TRANSPORT === 'brevo' && !config.BREVO_API_KEY) throw new Error('BREVO_API_KEY is required for the Brevo mail transport');
  if (config.MAIL_TRANSPORT === 'mailjet' && (!config.MAILJET_API_KEY || !config.MAILJET_API_SECRET)) throw new Error('MAILJET_API_KEY and MAILJET_API_SECRET are required for the Mailjet transport');
  if (config.MAIL_TRANSPORT === 'smtp' && (!config.SMTP_HOST || !config.SMTP_PORT)) throw new Error('SMTP_HOST and SMTP_PORT are required for the SMTP mail transport');
  const origin = new URL(result.data.APP_ORIGIN);
  if (origin.origin !== result.data.APP_ORIGIN) throw new Error('APP_ORIGIN must be an exact origin without a path or trailing slash');
  if (result.data.NODE_ENV==='production' && origin.protocol!=='https:') throw new Error('Production APP_ORIGIN must use HTTPS');
  const apiOrigin=new URL(result.data.API_ORIGIN);
  if(apiOrigin.origin!==result.data.API_ORIGIN || (result.data.NODE_ENV==='production' && apiOrigin.protocol!=='https:'))throw new Error('API_ORIGIN must be an exact HTTPS origin in production');
  if(Boolean(result.data.GOOGLE_CLIENT_ID)!==Boolean(result.data.GOOGLE_CLIENT_SECRET))throw new Error('Both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required to enable Google login');
  for (const name of ['S3_ENDPOINT','S3_PUBLIC_ENDPOINT'] as const) {
    const endpoint=new URL(result.data[name]);
    if (result.data.NODE_ENV==='production' && endpoint.protocol!=='https:') throw new Error(`${name} must use HTTPS in production`);
  }
  if (config.S3_VERIFY_PARTS_FROM_OBJECT && config.UPLOAD_MAX_BYTES > 50_000_000) throw new Error('Stored-byte verification requires UPLOAD_MAX_BYTES at or below 50 MB');
  if(result.data.UPLOAD_PART_SIZE<5_242_880)throw new Error('UPLOAD_PART_SIZE must be at least 5 MiB');
  return result.data;
}
