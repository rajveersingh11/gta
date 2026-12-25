-- Harden search_path on trigger function flagged by Supabase security linter (0011_function_search_path_mutable).

ALTER FUNCTION public.prevent_audit_mutation()
  SET search_path = public, pg_temp;
