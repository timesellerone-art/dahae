import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseProjectUrl } from "@/lib/supabase-url";

let browserClient: SupabaseClient | null | undefined;

export function getSupabase(): SupabaseClient | null {
  const url = supabaseProjectUrl();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey || typeof window === "undefined") return null;
  if (browserClient) return browserClient;
  browserClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: window.localStorage,
    },
  });
  return browserClient;
}
