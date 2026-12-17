/**
 * Next.js 16 Network Proxy Boundary (OWASP A01 / A07)
 *
 * 1. Enforces same-origin CSRF checks on state-changing `/api/*` requests.
 * 2. Refreshes Supabase SSR auth cookies across navigation and Server Components.
 * 3. Defense-in-depth redirect of unauthenticated requests on protected routes
 *    (individual Route Handlers and Server Components still verify `auth.getUser()` + RLS).
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin } from "@/lib/security/http";

const PROTECTED_PREFIXES = ["/dashboard", "/customers", "/inventory", "/pages", "/summary", "/admin"];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Same-origin CSRF guard on state-changing API mutations (excluding Bearer cron endpoints)
  if (pathname.startsWith("/api/") && !pathname.startsWith("/api/cron/")) {
    if (!assertSameOrigin(request)) {
      return NextResponse.json(
        {
          error: {
            code: "ORIGIN_MISMATCH",
            message: "Cross-origin state-changing request rejected.",
          },
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes("dummy")) {
    return response;
  }

  // 2. Refresh Supabase SSR auth session cookies
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 3. Redirect unauthenticated users away from protected store surfaces
  if (!user && isProtectedPath(pathname)) {
    const loginUrl = new URL("/login?error=session_expired", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|assets/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
