import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

const AUTH_PROTECTED_PREFIXES = ["/merchant", "/dashboard", "/onboarding", "/scanner", "/admin"];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });

  const pathname = request.nextUrl.pathname;
  const isPublicAuthPage = pathname === "/admin/login";
  const requiresAuth =
    !isPublicAuthPage &&
    AUTH_PROTECTED_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );

  // Never attach private tokens from /card/[token] in referrer headers
  if (pathname.startsWith("/card/")) {
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("Cache-Control", "no-store, private");
  }

  const { url, anonKey, isConfigured } = getSupabasePublicEnv();
  if (!isConfigured) {
    return response;
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-") && Boolean(cookie.value));

  // Public routes with no auth session cookie do not need any Supabase Auth round-trip
  if (!requiresAuth && !hasAuthCookie) {
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({
          request,
        });
        if (pathname.startsWith("/card/")) {
          response.headers.set("Referrer-Policy", "no-referrer");
          response.headers.set("Cache-Control", "no-store, private");
        }
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  let isAuthenticated = false;
  try {
    const claimsResult = await supabase.auth.getClaims();
    if (!claimsResult.error && claimsResult.data?.claims?.sub) {
      isAuthenticated = true;
    } else if (requiresAuth) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      isAuthenticated = Boolean(user);
    }
  } catch {
    if (requiresAuth) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      isAuthenticated = Boolean(user);
    }
  }

  if (requiresAuth && !isAuthenticated) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}
