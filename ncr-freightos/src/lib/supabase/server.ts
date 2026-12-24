import { createClient, SupabaseClient } from '@supabase/supabase-js';

export function isSupabaseAdminConfigured(): boolean {
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  if (process.env.NODE_ENV === 'production' && !configured) {
    throw new Error('Supabase Service Role env vars are required in production.');
  }
  return configured;
}

let cachedAdminClient: { key: string; client: SupabaseClient } | null = null;

export function createSupabaseAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Supabase Service Role env vars are not configured.');
  }
  const cacheKey = `${url}\n${serviceKey}`;
  if (cachedAdminClient?.key === cacheKey) {
    return cachedAdminClient.client;
  }
  const client = createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  cachedAdminClient = { key: cacheKey, client };
  return client;
}
