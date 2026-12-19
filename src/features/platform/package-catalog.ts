import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function getPackageCatalog() {
  const db = await createClient();
  return db
    .from("packages")
    .select(
      "id,key,name,tier,is_available,current_version_id,package_versions!package_versions_package_id_fkey(id,version,monthly_price,annual_price,currency,is_published)",
    )
    .order("name");
}

export function packageStatus(p: { is_available: boolean; current_version_id: string | null }) {
  return !p.is_available ? "archived" : p.current_version_id ? "live" : "draft";
}

type CatalogRow = NonNullable<Awaited<ReturnType<typeof getPackageCatalog>>["data"]>[number];
export function currentPackageVersion(p: CatalogRow) {
  return p.package_versions.find((v) => v.id === p.current_version_id && v.is_published === true);
}

export function filterCatalog(rows: CatalogRow[], query?: string, status?: string, tier?: string) {
  const q = query?.trim().slice(0, 100).toLowerCase();
  return rows.filter(
    (p) =>
      (!q || [p.name, p.key].some((v) => v.toLowerCase().includes(q))) &&
      (!status || !["live", "draft", "archived"].includes(status) || packageStatus(p) === status) &&
      (!tier || !["starter", "professional", "enterprise", "custom"].includes(tier) || p.tier === tier),
  );
}
