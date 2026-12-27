/** Definite absent-function response or verified mismatching ledger; network/auth failures stay unknown. */
export function developmentSchemaReadiness(data: unknown, errorCode?: string | null) {
  if (!errorCode && data === true) return "ready" as const;
  if (!errorCode && data === false) return "mismatch" as const;
  if (errorCode === "PGRST202" || errorCode === "42883") return "pending" as const;
  return "unknown" as const;
}
