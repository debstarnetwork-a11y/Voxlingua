import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl = (import.meta.env?.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawAnonKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

function isPlaceholder(value: string): boolean {
  if (!value) return true;
  const lower = value.toLowerCase();
  return (
    lower.includes('your_project_ref') ||
    lower.includes('your_supabase_anon_key') ||
    lower.includes('your-project') ||
    lower === 'placeholder'
  );
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured: boolean =
  !isPlaceholder(rawUrl) &&
  !isPlaceholder(rawAnonKey) &&
  isValidHttpUrl(rawUrl);

export const supabaseConfigMessage: string | null = isSupabaseConfigured
  ? null
  : 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your local .env file (or Vercel Environment Variables) to enable cloud sync, authentication, and admin RBAC. Until then, VoxLingua runs in local guest mode using browser storage.';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
