const DEVELOPMENT_SECRETS = new Set([
  'ncr-freightos-dev-session-secret-change-in-prod',
  'ncr-freightos-local-sandbox-only',
]);

function isHttpsUrl(value, requireOriginOnly = false) {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      (!requireOriginOnly ||
        (url.pathname === '/' && !url.search && !url.hash))
    );
  } catch {
    return false;
  }
}

export function validateProductionEnvironment(env) {
  const issues = [];
  const sessionSecret = env.SESSION_SECRET?.trim() || '';
  if (
    sessionSecret.length < 32 ||
    DEVELOPMENT_SECRETS.has(sessionSecret)
  ) {
    issues.push('SESSION_SECRET must be unique and at least 32 characters.');
  }
  if (!isHttpsUrl(env.APP_ORIGIN?.trim() || '', true)) {
    issues.push('APP_ORIGIN must be the canonical HTTPS origin without a path.');
  }
  if (!isHttpsUrl(env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '', true)) {
    issues.push('NEXT_PUBLIC_SUPABASE_URL must be a valid HTTPS origin without a path.');
  }
  if (!env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    issues.push('SUPABASE_SERVICE_ROLE_KEY is required.');
  }
  if (env.ENABLE_DEMO_AUTH?.trim().toLowerCase() === 'true') {
    issues.push('ENABLE_DEMO_AUTH must be false or unset in production.');
  }
  const adminInviteCode = env.ADMIN_INVITE_CODE?.trim() || '';
  if (adminInviteCode === 'NCR-ADMIN-2026') {
    issues.push('ADMIN_INVITE_CODE must not use the default development value.');
  } else if (adminInviteCode && adminInviteCode.length < 12) {
    issues.push('ADMIN_INVITE_CODE must be at least 12 characters when configured.');
  }

  const cfId = env.CASHFREE_PAYOUT_CLIENT_ID?.trim() || '';
  const cfSecret = env.CASHFREE_PAYOUT_CLIENT_SECRET?.trim() || '';
  const cfWebhook = env.CASHFREE_WEBHOOK_SECRET?.trim() || '';
  if (cfId || cfSecret || cfWebhook) {
    if (!cfId || !cfSecret || !cfWebhook) {
      issues.push(
        'Cashfree configuration is incomplete: set CASHFREE_PAYOUT_CLIENT_ID, CASHFREE_PAYOUT_CLIENT_SECRET, and CASHFREE_WEBHOOK_SECRET together.'
      );
    }
    if (env.CASHFREE_ENV?.trim() !== 'PRODUCTION') {
      issues.push('CASHFREE_ENV must be PRODUCTION when Cashfree credentials are configured.');
    }
  }

  const notifUrl = env.NOTIFICATION_PROVIDER_URL?.trim() || '';
  const notifToken = env.NOTIFICATION_PROVIDER_TOKEN?.trim() || '';
  const notifCron = env.NOTIFICATION_CRON_SECRET?.trim() || '';
  if (notifUrl || notifToken || notifCron) {
    if (!isHttpsUrl(notifUrl)) {
      issues.push('NOTIFICATION_PROVIDER_URL must be a valid HTTPS URL when notifications are configured.');
    }
    if (!notifToken) {
      issues.push('NOTIFICATION_PROVIDER_TOKEN is required when notifications are configured.');
    }
    if (notifCron.length < 24) {
      issues.push('NOTIFICATION_CRON_SECRET must be at least 24 characters when notifications are configured.');
    }
  }

  const recurringCron = env.RECURRING_CRON_SECRET?.trim() || '';
  if (recurringCron && recurringCron.length < 24) {
    issues.push('RECURRING_CRON_SECRET must be at least 24 characters when configured.');
  }
  return issues;
}
