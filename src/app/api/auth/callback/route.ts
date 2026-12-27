import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/config/env";
import { authCallbackPaths, isEmailedResetLink } from "@/features/auth/access-routing";
import { recordSignIn } from "@/features/profile/record-sign-in";
import { createClient } from "@/lib/supabase/server";

/** Handles Supabase email links (password recovery, email verification) using the PKCE code exchange. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  // Use the public address the link was issued for: behind a proxy request.url can name an internal host,
  // and a redirect there would drop the new session cookie.
  const paths = authCallbackPaths(url.searchParams.get("next"));

  // Browsers carry the "#" part across this redirect.
  if (isEmailedResetLink(url.searchParams))
    return NextResponse.redirect(new URL(`${paths.success}/open`, publicEnv.NEXT_PUBLIC_APP_URL));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      await recordSignIn(supabase);
      return NextResponse.redirect(new URL(paths.success, publicEnv.NEXT_PUBLIC_APP_URL));
    }
  }
  return NextResponse.redirect(new URL(paths.failure, publicEnv.NEXT_PUBLIC_APP_URL));
}
