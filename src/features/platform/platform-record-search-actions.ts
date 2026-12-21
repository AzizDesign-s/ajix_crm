"use server";
import { decidePlatformAccess } from "@/lib/auth/platform-decision";
import { getAccessSummary } from "@/lib/auth/session";
import { platformSearchQuery } from "./platform-record-search";
import { readPlatformRecordMatches } from "./platform-record-search-read";

export async function searchPlatformRecordsPreview(term: string) {
  const access = decidePlatformAccess(await getAccessSummary());
  if (access.kind !== "allowed") return [];
  const { pattern } = platformSearchQuery({ q: term });
  return readPlatformRecordMatches(access.access, pattern, 3);
}
