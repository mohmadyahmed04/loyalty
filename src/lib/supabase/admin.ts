import "server-only";
import { createClient } from "@supabase/supabase-js";
import { assertSupabasePublicEnv } from "./env";

/**
 * Server-only privileged Supabase client.
 * NEVER import in client components or leak SUPABASE_SERVICE_ROLE_KEY to the browser.
 * Used strictly in server actions / route handlers that enforce explicit cryptographic token or rate-limit validation.
 */
export function createSupabaseAdminClient() {
  const { url } = assertSupabasePublicEnv();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey || serviceRoleKey.includes("your-supabase-service-role-key")) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing. Set it in server environment variables (.env.local).",
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
