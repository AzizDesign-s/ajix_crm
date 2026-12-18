import { createHmac, timingSafeEqual } from "node:crypto";

/** Verifies Meta's X-Hub-Signature-256 header against the raw request body. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header || !header.startsWith("sha256=")) return false;
  const received = Buffer.from(header.slice(7), "hex");
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/** Constant-time comparison for shared secrets such as CRON_SECRET or verify tokens. */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export type MetaLeadChange = {
  pageId: string;
  formId: string | null;
  leadgenId: string;
  createdTime: number | null;
  adId: string | null;
  campaignId: string | null;
};

/** Extracts leadgen changes from a Meta webhook payload (object = page). */
export function parseMetaLeadPayload(payload: unknown): MetaLeadChange[] {
  if (!payload || typeof payload !== "object") return [];
  const body = payload as { object?: string; entry?: unknown[] };
  if (body.object !== "page" || !Array.isArray(body.entry)) return [];
  const out: MetaLeadChange[] = [];
  for (const entry of body.entry) {
    const e = entry as { id?: string; changes?: { field?: string; value?: Record<string, unknown> }[] };
    for (const change of e.changes ?? []) {
      if (change.field !== "leadgen" || !change.value) continue;
      const v = change.value;
      const leadgenId =
        typeof v.leadgen_id === "string" || typeof v.leadgen_id === "number" ? String(v.leadgen_id) : null;
      const pageId = String(v.page_id ?? e.id ?? "");
      if (!leadgenId || !pageId) continue;
      out.push({
        pageId,
        leadgenId,
        formId: v.form_id ? String(v.form_id) : null,
        createdTime: typeof v.created_time === "number" ? v.created_time : null,
        adId: v.ad_id ? String(v.ad_id) : null,
        campaignId: v.campaign_id ? String(v.campaign_id) : null,
      });
    }
  }
  return out;
}

/** Maps Meta lead field_data to CRM lead fields. */
export function mapMetaFieldData(fieldData: { name: string; values?: string[] }[]) {
  const get = (...names: string[]) => {
    for (const n of names) {
      const hit = fieldData.find((f) => f.name.toLowerCase() === n);
      if (hit?.values?.[0]) return hit.values[0].trim();
    }
    return undefined;
  };
  const fullName = get("full_name", "name");
  let firstName = get("first_name");
  let lastName = get("last_name");
  if (!firstName && fullName) {
    const parts = fullName.split(/\s+/);
    firstName = parts.shift();
    lastName = parts.join(" ") || undefined;
  }
  const known = new Set([
    "full_name",
    "name",
    "first_name",
    "last_name",
    "email",
    "phone_number",
    "phone",
    "company_name",
    "job_title",
    "city",
  ]);
  const extra: Record<string, string> = {};
  for (const f of fieldData) if (!known.has(f.name.toLowerCase()) && f.values?.[0]) extra[f.name] = f.values.join(", ");
  return {
    first_name: firstName ?? "Meta lead",
    last_name: lastName,
    email: get("email"),
    phone: get("phone_number", "phone"),
    company_name: get("company_name"),
    job_title: get("job_title"),
    city: get("city"),
    extra,
  };
}
