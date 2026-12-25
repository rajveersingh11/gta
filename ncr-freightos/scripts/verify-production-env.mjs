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
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    ENABLE_DEMO_AUTH: 'true',
  }).some((issue) => issue.startsWith('ENABLE_DEMO_AUTH'))
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    ADMIN_INVITE_CODE: 'NCR-ADMIN-2026',
  }).some((issue) => issue.startsWith('ADMIN_INVITE_CODE'))
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    ADMIN_INVITE_CODE: 'short',
  }).some((issue) => issue.startsWith('ADMIN_INVITE_CODE'))
);
assert.deepEqual(
  validateProductionEnvironment({
    ...validEnvironment,
    ADMIN_INVITE_CODE: 'prod-invite-code-1234',
  }),
  []
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    CASHFREE_PAYOUT_CLIENT_ID: 'cf-id',
  }).some((issue) => issue.startsWith('Cashfree configuration'))
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    CASHFREE_PAYOUT_CLIENT_ID: 'cf-id',
    CASHFREE_PAYOUT_CLIENT_SECRET: 'cf-secret',
    CASHFREE_WEBHOOK_SECRET: 'cf-webhook',
    CASHFREE_ENV: 'SANDBOX',
  }).some((issue) => issue.startsWith('CASHFREE_ENV'))
);
assert.deepEqual(
  validateProductionEnvironment({
    ...validEnvironment,
    CASHFREE_PAYOUT_CLIENT_ID: 'cf-id',
    CASHFREE_PAYOUT_CLIENT_SECRET: 'cf-secret',
    CASHFREE_WEBHOOK_SECRET: 'cf-webhook',
    CASHFREE_ENV: 'PRODUCTION',
  }),
  []
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    NOTIFICATION_PROVIDER_URL: 'http://insecure.example/send',
    NOTIFICATION_PROVIDER_TOKEN: 'tok',
    NOTIFICATION_CRON_SECRET: 'short',
  }).some((issue) => issue.startsWith('NOTIFICATION_PROVIDER_URL'))
);
assert.deepEqual(
  validateProductionEnvironment({
    ...validEnvironment,
    NOTIFICATION_PROVIDER_URL: 'https://notify.example/send',
    NOTIFICATION_PROVIDER_TOKEN: 'tok',
    NOTIFICATION_CRON_SECRET: 'cron-secret-with-at-least-24-chars',
  }),
  []
);
assert.ok(
  validateProductionEnvironment({
    ...validEnvironment,
    RECURRING_CRON_SECRET: 'too-short',
  }).some((issue) => issue.startsWith('RECURRING_CRON_SECRET'))
);
assert.deepEqual(
  validateProductionEnvironment({
    ...validEnvironment,
    RECURRING_CRON_SECRET: 'recurring-cron-secret-24-chars',
  }),
  []
);

console.log('Production environment validation checks passed.');
