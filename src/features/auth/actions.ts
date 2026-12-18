"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { publicEnv } from "@/config/env";
import { integrations } from "@/config/server-env";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { passwordSchema } from "@/lib/validation/schemas";

function safeNext(next: unknown, fallback: string) {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next.replace(/^\/(en|ar)(?=\/|$)/, "") || fallback;
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
  next: z.string().optional(),
});

export async function signInAction(input: unknown) {
  return runAction(async () => {
    const { email, password, next } = parseInput(loginSchema, input);
    const ip = await clientIp();
    if (!(await rateLimit(`login:${ip}:${email}`, 8, 300)) || !(await rateLimit(`login-ip:${ip}`, 40, 300))) {
      throw new ActionError("Too many attempts. Please wait a minute and try again.", "rate_limited");
    }
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      logger.info("login failed", { email: email.replace(/(.{2}).*@/, "$1***@"), code: error.code });
      if (error.code === "email_not_confirmed")
        throw new ActionError("Please verify your email address before signing in.", "unconfirmed");
      throw new ActionError("Incorrect email or password.", "invalid_credentials");
    }
    const { data: summary } = await supabase.rpc("my_access_summary");
    const s = summary as {
      platform: { status: string; mfa_required: boolean } | null;
      organizations: { membership_status: string }[];
    } | null;
    const fallback = s?.organizations.some((o) => o.membership_status === "active")
      ? "/app"
      : s?.platform
        ? "/admin"
        : "/unauthorized?reason=no_workspace";
    const target = safeNext(next, fallback);

    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2")
      return { redirect: `/mfa?next=${encodeURIComponent(target)}` };
    if (s?.platform?.status === "active" && s.platform.mfa_required && target.startsWith("/admin")) {
      return { redirect: `/mfa?next=${encodeURIComponent(target)}` };
    }
    return { redirect: target };
  });
}

export async function requestPasswordReset(input: unknown) {
  return runAction(async () => {
    const { email } = parseInput(z.object({ email: z.string().trim().toLowerCase().email() }), input);
    const ip = await clientIp();
    if (!(await rateLimit(`reset:${ip}`, 5, 900)))
      throw new ActionError("Too many attempts. Please wait a minute and try again.", "rate_limited");
    const locale = await getLocale();
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${publicEnv.NEXT_PUBLIC_APP_URL}/api/auth/callback?next=/${locale}/reset-password`,
    });
    if (error) logger.warn("password reset request failed", { code: error.code });
    return undefined;
  });
}

export async function updatePasswordAction(input: unknown) {
  return runAction(async () => {
    const { password } = parseInput(passwordSchema, input);
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (!data?.claims) throw new ActionError("Your reset link has expired. Request a new one.", "expired");
    const { error } = await supabase.auth.updateUser({ password });
    if (error)
      throw new ActionError(
        error.code === "same_password"
          ? "Choose a password you have not used before."
          : "Could not update the password. Request a new link.",
        "update_failed",
      );
    return undefined;
  });
}

export async function getInvitationPreview(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invitation", { p_token: token });
  return data as {
    email: string;
    full_name: string | null;
    kind: string;
    status: string;
    organization_name: string | null;
    role_name: string;
    expires_at: string;
  } | null;
}

const acceptSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  full_name: z.string().trim().min(1).max(120).optional(),
  password: z.string().optional(),
  confirm: z.string().optional(),
});

/**
 * Accepts an invitation. New users choose a password here; the token proves
 * control of the email address, so the account is created pre-confirmed.
 */
export async function acceptInvitationAction(input: unknown) {
  return runAction(async () => {
    const data = parseInput(acceptSchema, input);
    const ip = await clientIp();
    if (!(await rateLimit(`invite:${ip}`, 20, 900)))
      throw new ActionError("Too many attempts. Please wait a minute and try again.", "rate_limited");
    const supabase = await createClient();
    const invitation = await getInvitationPreview(data.token);
    if (!invitation || invitation.status !== "pending")
      throw new ActionError("This invitation is invalid or has expired.", "invalid");

    const { data: claims } = await supabase.auth.getClaims();
    if (!claims?.claims) {
      const { password } = parseInput(passwordSchema, { password: data.password, confirm: data.confirm });
      if (!integrations.serviceRole)
        throw new ActionError("Account creation requires SUPABASE_SERVICE_ROLE_KEY on the server.", "not_configured");
      const admin = createAdminClient();
      const { error: createError } = await admin.auth.admin.createUser({
        email: invitation.email,
        password,
        email_confirm: true,
        user_metadata: { full_name: data.full_name ?? invitation.full_name ?? "" },
      });
      if (createError) {
        if (createError.code === "email_exists" || /already/i.test(createError.message)) {
          throw new ActionError(
            "An account with this email already exists. Sign in first, then open the invitation link again.",
            "exists",
          );
        }
        logger.error("invite account creation failed", { code: createError.code });
        throw new ActionError("Could not create your account.", "create_failed");
      }
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: invitation.email, password });
      if (signInError)
        throw new ActionError("Account created. Please sign in to finish accepting the invitation.", "signin_failed");
    }

    const { data: result, error } = await supabase.rpc("accept_invitation", { p_token: data.token });
    if (error)
      throw new ActionError(
        error.code === "42501" || error.code === "P0001" ? error.message : "Could not accept the invitation.",
        "accept_failed",
      );
    const kind = (result as { kind: string }).kind;
    return { redirect: kind === "platform" ? "/mfa?next=/admin" : "/app" };
  });
}

export async function signOutEverywhere() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "global" });
}
