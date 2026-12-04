import { createBrowserClient } from '@supabase/ssr';

export const getSupabaseBrowserClient = () => {
  const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL || '';
  const supabaseAnonKey = import.meta.env.PUBLIC_SUPABASE_ANON_KEY || '';

  return createBrowserClient(supabaseUrl, supabaseAnonKey);
};

export const API_BASE_URL = 'http://localhost:3001/api';

// Cabecera para el API Express: envía el token de la sesión actual (se renueva solo).
export const authHeaders = async (): Promise<Record<string, string>> => {
  const { data } = await getSupabaseBrowserClient().auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
};
