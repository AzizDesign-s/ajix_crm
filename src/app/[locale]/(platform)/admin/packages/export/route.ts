import { commercialCopy } from "@/features/platform/commercial-copy";
import {
  currentPackageVersion,
  filterCatalog,
  getPackageCatalog,
  packageStatus,
} from "@/features/platform/package-catalog";
import { requirePlatform } from "@/lib/auth/platform";
import { toCsv } from "@/lib/csv";

export async function GET(request: Request, ctx: { params: Promise<{ locale: string }> }) {
  const { locale } = await ctx.params;
  await requirePlatform("packages.manage");
  const c = commercialCopy(locale);
  const q = new URL(request.url).searchParams;
  const { data, error } = await getPackageCatalog();
  if (error) return new Response(c.loadFailed, { status: 503, headers: { "Cache-Control": "no-store" } });
  const rows = filterCatalog(
    data ?? [],
    q.get("q") ?? undefined,
    q.get("status") ?? undefined,
    q.get("tier") ?? undefined,
  ).map((p) => {
    const v = currentPackageVersion(p);
    return {
      name: p.name,
      key: p.key,
      tier: p.tier,
      status: c[packageStatus(p)],
      version: v?.version,
      monthly: v?.monthly_price,
      annual: v?.annual_price,
      currency: v?.currency,
    };
  });
  return new Response(
    toCsv(
      [
        { key: "name", label: c.settings },
        { key: "key", label: c.packageKey },
        { key: "tier", label: c.tier },
        { key: "status", label: "Status" },
        { key: "version", label: c.version },
        { key: "monthly", label: c.monthly },
        { key: "annual", label: c.annual },
        { key: "currency", label: "Currency" },
      ],
      rows,
    ),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="ajix-packages.csv"',
        "Cache-Control": "private, no-store",
      },
    },
  );
}
