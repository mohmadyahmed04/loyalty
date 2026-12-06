"use client";

import { createBrowserClient } from "@supabase/ssr";
import { assertSupabasePublicEnv } from "./env";

let browserClient: ReturnType<typeof createBrowserClient> | null = null;

export function createSupabaseBrowserClient() {
  if (!browserClient) {
    const { url, anonKey } = assertSupabasePublicEnv();
    browserClient = createBrowserClient(url, anonKey);
  }
  return browserClient;
}
