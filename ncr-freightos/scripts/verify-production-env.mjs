import assert from 'node:assert/strict';
import { validateProductionEnvironment } from './production-env.mjs';

const validEnvironment = {
  SESSION_SECRET: 'test-only-session-secret-that-is-long-enough-123456',
  APP_ORIGIN: 'https://freight.example',
  NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-only-service-role-placeholder',
};

assert.deepEqual(validateProductionEnvironment(validEnvironment), []);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    SESSION_SECRET: 'short',
  }).some((issue) => issue.startsWith('SESSION_SECRET'))
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    SESSION_SECRET: 'ncr-freightos-dev-session-secret-change-in-prod',
  }).some((issue) => issue.startsWith('SESSION_SECRET'))
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    APP_ORIGIN: 'http://freight.example',
  }).some((issue) => issue.startsWith('APP_ORIGIN'))
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    NEXT_PUBLIC_SUPABASE_URL: 'not-a-url',
  }).some((issue) => issue.startsWith('NEXT_PUBLIC_SUPABASE_URL'))
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co/rest/v1',
  }).some((issue) => issue.startsWith('NEXT_PUBLIC_SUPABASE_URL'))
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    SUPABASE_SERVICE_ROLE_KEY: ' ',
  }).some((issue) => issue.startsWith('SUPABASE_SERVICE_ROLE_KEY'))
);

console.log('Production environment validation checks passed.');
