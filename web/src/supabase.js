import { createClient } from "@supabase/supabase-js";

// The publishable key is intended for browser use. Row Level Security is the
// actual authorization boundary; never put a secret/service-role key here.
export const supabase = createClient(
  "https://qlmynrfszahtfouybpap.supabase.co",
  "sb_publishable_BOJ9a8L_zxqg71pB9iOngA_orJsoYS_",
  { auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true } }
);
