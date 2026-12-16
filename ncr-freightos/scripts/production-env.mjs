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
  return issues;
}
