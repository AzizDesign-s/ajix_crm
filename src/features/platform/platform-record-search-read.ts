import "server-only";
import type { PlatformAccess } from "@/lib/permissions";
import { phoneSearchDigits } from "@/lib/phone";
import { createClient, type SupabaseServerClient } from "@/lib/supabase/server";
import { searchablePlatformSources, type PlatformSearchSource } from "./platform-record-search";

export type PlatformRecordGroup = {
  key: PlatformSearchSource["key"];
  error: boolean;
  rows: { id: string; label: string; href: string; detail?: string }[];
};

/** Finds the organization of a caller from their name, email or phone: its contact person or anyone who works there. */
async function organizationsByPerson(db: SupabaseServerClient, pattern: string, limit: number) {
  const digits = phoneSearchDigits(pattern.slice(1, -1));
  const any = (fields: readonly string[], phone: string) =>
    [...fields.map((field) => `${field}.ilike.${pattern}`), ...(digits ? [`${phone}.like.%${digits}%`] : [])].join(",");
  const [contacts, people] = await Promise.all([
    db
      .from("organizations")
      .select("id,name,contact_name,contact_email")
      .or(any(["contact_name", "contact_email", "contact_phone"], "contact_phone"))
      .order("name")
      .limit(limit),
    db
      .from("profiles")
      .select("id,full_name,email")
      .or(any(["full_name", "email", "phone"], "phone"))
      .order("full_name")
      .limit(20),
  ]);
  const found = new Map<string, { id: string; label: string; detail?: string }>();
  for (const row of contacts.data ?? [])
    found.set(row.id, {
      id: row.id,
      label: row.name,
      detail: [row.contact_name, row.contact_email].filter(Boolean).join(" · ") || undefined,
    });
  if (people.data?.length) {
    const byId = new Map(people.data.map((person) => [person.id as string, person]));
    const { data } = await db
      .from("organization_memberships")
      .select("user_id,organization_id,organizations(name)")
      .in("user_id", [...byId.keys()])
      .limit(40);
    for (const row of (data ?? []) as unknown as {
      user_id: string;
      organization_id: string;
      organizations: { name: string } | null;
    }[]) {
      const person = byId.get(row.user_id);
      if (row.organizations && person)
        found.set(row.organization_id, {
          id: row.organization_id,
          label: row.organizations.name,
          detail: [person.full_name, person.email].filter(Boolean).join(" · ") || undefined,
        });
    }
  }
  return [...found.values()];
}

export async function readPlatformRecordMatches(
  access: PlatformAccess,
  pattern: string,
  limit: number,
  type?: string,
): Promise<PlatformRecordGroup[]> {
  const sources = searchablePlatformSources(access).filter((source) => !type || type === source.key);
  if (!pattern || !sources.length) return [];
  const db = await createClient();
  return Promise.all(
    sources.map(async (source) => {
      const { data, error } = await db
        .from(source.table)
        .select("id," + source.label)
        .ilike(source.label, pattern)
        .order(source.label)
        .order("id")
        .limit(limit);
      const records = (error ? [] : (data ?? [])) as unknown as {
        id: string;
        name?: string;
        invoice_number?: string;
      }[];
      const rows: PlatformRecordGroup["rows"] = records.flatMap((record) => {
        const label = record[source.label];
        return label ? [{ id: record.id, label, href: source.url + encodeURIComponent(record.id) }] : [];
      });
      if (source.key === "organizations" && !error)
        for (const match of await organizationsByPerson(db, pattern, limit))
          if (rows.length < limit && !rows.some((row) => row.id === match.id))
            rows.push({ ...match, href: source.url + encodeURIComponent(match.id) });
      return { key: source.key, rows, error: !!error };
    }),
  );
}
