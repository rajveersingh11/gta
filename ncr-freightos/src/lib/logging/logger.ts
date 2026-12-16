export type LogLevel = 'info' | 'warn' | 'error';

const REDACTED_KEY_PATTERN =
  /(password|secret|token|otp|cookie|authorization|invitecode|pan|aadhaar|bankaccount|accountno|ifsc|utr|privatekey|service_role)/i;

function sanitizeFields(
  fields?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!fields) return undefined;
  const out: Record<string, unknown> = {};
  for (const [rawKey, value] of Object.entries(fields).slice(0, 30)) {
    const key = rawKey.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 64);
    if (!key) continue;
    if (REDACTED_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
    } else if (value instanceof Error) {
      out[key] = { name: value.name, message: value.message.slice(0, 300) };
    } else if (typeof value === 'string') {
      out[key] = value.slice(0, 300);
    } else if (
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      value === null
    ) {
      out[key] = value;
    } else {
      out[key] = '[OMITTED]';
    }
  }
  return out;
}

export function logEvent(
  level: LogLevel,
  event: string,
  options?: {
    requestId?: string | null;
    fields?: Record<string, unknown>;
  }
): void {
  const payload = {
    level,
    event,
    ts: new Date().toISOString(),
    ...(options?.requestId ? { requestId: options.requestId } : {}),
    ...(sanitizeFields(options?.fields) || {}),
  };
  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}
