"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { publicEnv } from "@/config/env";
import { signInDestination } from "./access-routing";
import { isRecentRecovery, passwordUpdateCode } from "./password-error-model";
import type { AccessSummary } from "@/lib/auth/session";
import { integrations } from "@/config/server-env";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordSignIn } from "@/features/profile/record-sign-in";
import { createClient } from "@/lib/supabase/server";
import { passwordSchema } from "@/lib/validation/schemas";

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
    await recordSignIn(supabase);
    const { data: summary, error: accessError } = await supabase.rpc("my_access_summary");
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const redirect = await signInDestination(accessError ? null : (summary as AccessSummary | null), aal, next, () =>
      supabase.rpc("discover_restricted_workspaces"),
    );
    return { redirect };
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

const emailedReset = z.object({
  access_token: z.string().min(20).max(8000),
  refresh_token: z.string().min(6).max(1000),
});

/** Starts a session from a reset link an administrator requested; any other kind of session is closed again. */
export async function openEmailedReset(input: unknown) {
  return runAction(async () => {
    const tokens = parseInput(emailedReset, input);
    if (!(await rateLimit(`reset-open:${await clientIp()}`, 20, 900)))
      throw new ActionError("Too many attempts. Please wait a minute and try again.", "rate_limited");
    const supabase = await createClient();
    const { auth } = supabase;
    const { error } = await auth.setSession(tokens);
    if (error) throw new ActionError("Your reset link has expired. Request a new one.", "expired");
    const { data } = await auth.getClaims();
    if (!isRecentRecovery(data?.claims)) {
      await auth.signOut({ scope: "local" });
      throw new ActionError("Your reset link has expired. Request a new one.", "expired");
    }
    await recordSignIn(supabase);
    return undefined;
  });
}

export async function updatePasswordAction(input: unknown) {
  return runAction(async () => {
    const { password } = parseInput(passwordSchema, input);
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    // A signed-in visitor must use Profile, which asks for the current password.
    if (!isRecentRecovery(data?.claims))
      throw new ActionError("Your reset link has expired. Request a new one.", "expired");
    const { error } = await supabase.auth.updateUser({ password });
    if (error)
      throw new ActionError(
        error.code === "same_password"
          ? "Choose a password you have not used before."
          : "Could not update the password. Request a new link.",
        passwordUpdateCode(error.code),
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
      await recordSignIn(supabase);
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
