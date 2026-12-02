import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true';

function required(name: string, devFallback: string): string {
  const value = process.env[name];
  if (value) return value;
  if (isProduction) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return devFallback;
}

const jwtSecret = required('JWT_SECRET', 'dev-only-secret-do-not-use-in-production');
if (isProduction && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production');
}

export const config = {
  isProduction,
  isTest,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: isTest
    ? required('TEST_DATABASE_URL', 'postgres://postgres:postgres@localhost:5433/crm_rbac_test')
    : (process.env.DATABASE_URL_POOLED || process.env.POSTGRES_URL || required('DATABASE_URL', 'postgres://postgres:postgres@localhost:5433/crm_rbac')),
  jwtSecret,
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? 8),
  cookieName: 'crm_session',
};
