import NextAuth from "next-auth";
import { NextResponse, type NextRequest } from "next/server";

import { authConfig } from "@/lib/auth.config";
import { isPrivatePhotoOptimizerSource } from "@/lib/media/invitation-photo-path";

const { auth } = NextAuth(authConfig);

const PROTECTED_PREFIXES = ["/dashboard", "/admin"];

/**
 * This proxy answers one question — is anyone signed in? — and leaves the
 * rest to the layouts.
 *
 * It used to turn away non-admins from `/admin` as well, and that check was
 * the reason a genuine admin could be locked out of their own panel. This
 * runs before rendering, without reading the database, so the only thing it can read is
 * the role stamped into the session cookie, and that role is written once at
 * sign-in (`auth.config.ts`) into a token that lasts a year (`auth.ts`).
 * Promote an account to ADMIN in the database and the cookie still says USER,
 * so the redirect fired before any page code could look at the record.
 *
 * Nothing is lost by dropping it: every `/admin` route renders under
 * `app/admin/layout.tsx`, which turns non-admins away after reading the
 * record, and every admin server action and API route calls `getAdmin()` for
 * itself. Those checks are both fresher and harder to route around than a
 * cookie inspection.
 */
const protectAccountRoutes = auth((req) => {
  const { pathname } = req.nextUrl;
  if (process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED === "1" && !req.auth?.user) {
    const library = "/admin/library";
    const legacyPdf = library + "/pdf-themes";
    const target = pathname === library + "/themes" || pathname === legacyPdf
      ? "/wedding-pdf-admin"
      : pathname === library + "/wedding-pdfs/new" ? "/wedding-pdf-admin/new"
      : pathname.startsWith(legacyPdf + "/") && /^[a-f0-9]{24}$/i.test(pathname.slice(legacyPdf.length + 1))
        ? "/wedding-pdf-admin/" + pathname.slice(legacyPdf.length + 1) : null;
    if (target) return NextResponse.redirect(new URL(target, process.env.PUBLIC_ORIGIN || req.nextUrl.origin));
  }
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname.startsWith(p));
  if (!isProtected) return NextResponse.next();

  if (!req.auth?.user) {
    const signInUrl = new URL("/sign-in", process.env.PUBLIC_ORIGIN || req.nextUrl.origin);
    signInUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
});

export default function proxy(req: NextRequest) {
  if (req.nextUrl.pathname === "/_next/image") {
    // Do not allow Next to cache photos outside the invitation gate. Other
    // image requests do not need Auth.js and keep their existing cache policy.
    return isPrivatePhotoOptimizerSource(req.nextUrl.searchParams.get("url"))
      ? new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } })
      : NextResponse.next();
  }
  // Auth.js exposes this wrapper with the app-route overload; this handler has no route params.
  return protectAccountRoutes(req, { params: Promise.resolve({}) });
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*", "/_next/image"],
};
