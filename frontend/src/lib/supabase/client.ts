import { createBrowserClient } from "@supabase/ssr";
import { publicConfig } from "@/lib/public-config";

export function createClient() {
  const url = publicConfig.supabaseUrl;
  const key = publicConfig.supabaseAnonKey;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  return createBrowserClient(url, key);
}
