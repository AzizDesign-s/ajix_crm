const messages = {
  rate_limited: "tooManyAttempts",
  validation: "inviteErrors.fields",
  same_password: "passwordErrors.same",
  wrong_current: "passwordErrors.current",
  mfa_required: "passwordErrors.mfa",
  expired: "passwordErrors.expired",
} as const;

/** Maps a safe password action code to translated copy; anything else stays generic. */
export function passwordErrorKey(code: string | undefined) {
  return code && Object.hasOwn(messages, code)
    ? messages[code as keyof typeof messages]
    : ("passwordErrors.failed" as const);
}

export function passwordFieldErrorKeys(errors: Record<string, string> | undefined) {
  return {
    ...(errors?.current ? { current: "passwordErrors.current" as const } : {}),
    ...(errors?.password ? { password: "passwordRules" as const } : {}),
    ...(errors?.confirm ? { confirm: "passwordsDontMatch" as const } : {}),
  };
}

/** Classifies the Auth provider's refusal without exposing its message. */
export function passwordUpdateCode(code: string | undefined) {
  if (code === "same_password") return "same_password";
  if (code === "insufficient_aal") return "mfa_required";
  return "update_failed";
}

const recoverySeconds = 3600;

/**
 * True only for a session opened by an emailed link within the last hour; password sign-ins never qualify.
 * The provider records a link opened in another browser (requested by an administrator) as "otp".
 */
export function isRecentRecovery(claims: { amr?: unknown } | null | undefined, now = Date.now()) {
  if (!Array.isArray(claims?.amr)) return false;
  return claims.amr.some((entry: { method?: unknown; timestamp?: unknown } | null) => {
    if ((entry?.method !== "recovery" && entry?.method !== "otp") || typeof entry.timestamp !== "number") return false;
    const age = now / 1000 - entry.timestamp;
    return age > -60 && age <= recoverySeconds;
  });
}
