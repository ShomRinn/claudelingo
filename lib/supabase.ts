import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

/**
 * Серверный клиент Supabase на service role key.
 * Ключ обходит RLS, поэтому клиент нельзя создавать в браузере.
 */
export function getSupabase(): SupabaseClient {
  if (typeof window !== "undefined") {
    throw new Error("getSupabase() вызван в браузере — ключ service role живёт только на сервере");
  }
  if (client) return client;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY не заданы в окружении");
  }

  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
