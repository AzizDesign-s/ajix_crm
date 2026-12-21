import "server-only";
import type { PlatformAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { searchablePlatformSources, type PlatformSearchSource } from "./platform-record-search";

export type PlatformRecordGroup = {
  key: PlatformSearchSource["key"];
  error: boolean;
  rows: { id: string; label: string; href: string }[];
};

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
      const rows = records.flatMap((record) => {
        const label = record[source.label];
        return label ? [{ id: record.id, label, href: source.url + encodeURIComponent(record.id) }] : [];
      });
      return { key: source.key, rows, error: !!error };
    }),
  );
}
