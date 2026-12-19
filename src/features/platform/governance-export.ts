import type { AccessSummary } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";

export const GOVERNANCE_EXPORT_LIMIT = 1000;

export const GOVERNANCE_EXPORT_FIELDS = "id,name,slug,status,data_retention_until,created_at" as const;
const fields = GOVERNANCE_EXPORT_FIELDS.split(",");

export function canExportGovernance(summary: Pick<AccessSummary, "platform" | "aal"> | null) {
  const role = summary?.platform;
  if (summary?.aal !== "aal2" || role?.status !== "active") return false;
  const permissions = role.permissions;
  return (
    permissions.includes("platform.all") ||
    (permissions.includes("organizations.read") && permissions.includes("settings.manage"))
  );
}

function protectSpreadsheet(value: unknown) {
  // Spreadsheet importers may trim whitespace before reading a formula.
  return typeof value === "string" && /^[\p{White_Space}\uFEFF]*[=+\-@]/u.test(value) ? "'" + value : value;
}

export function governanceCsv(rows: Record<string, unknown>[]) {
  return toCsv(
    fields.map((field) => ({ key: field, label: field })),
    rows.map((row) => Object.fromEntries(fields.map((field) => [field, protectSpreadsheet(row[field])]))),
  );
}
