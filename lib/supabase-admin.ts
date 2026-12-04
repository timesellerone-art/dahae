import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseProjectUrl } from "@/lib/supabase-url";

let adminClient: SupabaseClient | null | undefined;

export function getAdminSupabase(): SupabaseClient | null {
  const url = supabaseProjectUrl();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  if (adminClient) return adminClient;
  adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
  });
  return adminClient;
}
