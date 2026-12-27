import { z } from "zod";
import { toCsv } from "@/lib/csv";
export const employeeDirectoryExportRows = z
  .array(
    z.strictObject({
      name: z.string(),
      job_title: z.string().nullable(),
      role: z.string(),
      team: z.string().nullable(),
      license: z.enum(["full", "lite", "billing"]),
      status: z.enum(["active", "invited", "deactivated"]),
    }),
  )
  .max(5000);
export function employeeDirectoryCsv(
  raw: unknown,
  labels: Record<"name" | "job_title" | "role" | "team" | "license" | "status", string>,
  localize: (kind: "license" | "status", key: string) => string,
) {
  const parsed = employeeDirectoryExportRows.safeParse(raw);
  if (!parsed.success) return null;
  return toCsv(
    ["name", "job_title", "role", "team", "license", "status"].map((key) => ({
      key,
      label: labels[key as keyof typeof labels],
    })),
    parsed.data.map((row) => ({
      ...row,
      license: localize("license", row.license),
      status: localize("status", row.status),
    })),
  );
}

const input = z.strictObject({ confirmed: z.literal(true), locale: z.enum(["en", "ar"]) });
export async function readEmployeeExportConfirmation(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return null;
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > 1024)) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0,
    text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const result = input.safeParse(JSON.parse(text));
    return result.success ? result.data : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
