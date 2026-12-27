const messages = {
  rate_limited: "tooManyAttempts",
  invalid: "inviteInvalid",
  exists: "inviteErrors.exists",
  create_failed: "inviteErrors.create",
  not_configured: "inviteErrors.create",
  signin_failed: "inviteErrors.signIn",
  accept_failed: "inviteErrors.accept",
  validation: "inviteErrors.fields",
} as const;

/** Maps a safe acceptance error code to translated copy; unknown codes stay generic. */
export function inviteErrorKey(code: string | undefined) {
  return code && Object.hasOwn(messages, code)
    ? messages[code as keyof typeof messages]
    : ("signInPanel.genericError" as const);
}

const fields = {
  full_name: "inviteErrors.name",
  password: "passwordRules",
  confirm: "passwordsDontMatch",
} as const;

export function inviteFieldErrorKeys(errors: Record<string, string> | undefined) {
  return (Object.keys(fields) as (keyof typeof fields)[])
    .filter((field) => Boolean(errors?.[field]))
    .map((field) => [field, fields[field]] as const);
}
