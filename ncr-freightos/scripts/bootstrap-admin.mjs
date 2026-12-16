import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const ALLOW_ADDITIONAL = args.has('--allow-additional');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function hmacHash(secret, value) {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

function isHttpsOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

async function main() {
  if (DRY_RUN) {
    const sampleHash = hashPassword('DryRun!StrongPassword123');
    const [salt, key] = sampleHash.split(':');
    if (!salt || !key || salt.length !== 32 || key.length !== 128) {
      throw new Error('scrypt hash self-check failed.');
    }
    const required = [
      'NEXT_PUBLIC_SUPABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
      'SESSION_SECRET',
      'BOOTSTRAP_ADMIN_EMAIL',
      'BOOTSTRAP_ADMIN_NAME',
      'BOOTSTRAP_ADMIN_PASSWORD',
    ];
    const missing = required.filter((name) => !process.env[name]?.trim());
    console.log(
      JSON.stringify({
        ok: true,
        mode: 'DRY_RUN',
        hashFormatValid: true,
        missingEnvKeys: missing,
        note: 'No database writes were performed.',
      })
    );
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  const sessionSecret = process.env.SESSION_SECRET?.trim() || '';
  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL?.trim() || '').toLowerCase();
  const displayName = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || '';
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';

  if (!isHttpsOrigin(supabaseUrl)) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL must be a valid HTTPS URL.');
  }
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required.');
  }
  if (sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('BOOTSTRAP_ADMIN_EMAIL must be a valid email address.');
  }
  if (displayName.length < 2 || displayName.length > 100) {
    throw new Error('BOOTSTRAP_ADMIN_NAME must be between 2 and 100 characters.');
  }
  if (password.length < 12) {
    throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters.');
  }

  const sb = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  if (!ALLOW_ADDITIONAL) {
    const { count, error: countErr } = await sb
      .from('portal_users')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'admin')
      .eq('is_active', true);
    if (countErr) {
      throw new Error(`Unable to inspect existing admins: ${countErr.message}`);
    }
    if ((count || 0) > 0) {
      throw new Error(
        `Refusing bootstrap: ${count} active admin(s) already exist. Re-run with --allow-additional only if intentional.`
      );
    }
  }

  const { data: existing, error: existingErr } = await sb
    .from('portal_users')
    .select('id')
    .eq('email', email)
    .maybeSingle();
  if (existingErr) {
    throw new Error(`Unable to check existing user: ${existingErr.message}`);
  }
  if (existing) {
    throw new Error('A portal_users account with BOOTSTRAP_ADMIN_EMAIL already exists.');
  }

  const id = crypto.randomUUID();
  const { error: insertErr } = await sb.from('portal_users').insert({
    id,
    email,
    display_name: displayName,
    password_hash: hashPassword(password),
    role: 'admin',
    is_active: true,
  });
  if (insertErr) {
    throw new Error(`Failed to insert admin user: ${insertErr.message}`);
  }

  await sb.from('auth_audit_events').insert({
    event_type: 'ADMIN_BOOTSTRAPPED',
    outcome: 'success',
    actor_role: 'admin',
    identifier_hash: hmacHash(sessionSecret, email),
    reason: 'controlled_cli_bootstrap',
    ip_hash: hmacHash(sessionSecret, 'cli-local'),
  });

  console.log(`Admin account bootstrapped cleanly (id=${id}). Clear BOOTSTRAP_ADMIN_PASSWORD from env now.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
