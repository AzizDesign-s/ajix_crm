import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatNumber } from "@/lib/utils";

const kinds = ["lead", "contact", "company", "deal", "quotation", "product", "activity", "other"] as const;
const breakdown = z.array(
  z.object({ kind: z.enum(kinds), files: z.number().int().nonnegative(), bytes: z.number().nonnegative() }),
);

export async function StorageBreakdown({ org, locale }: { org: string; locale: string }) {
  const t = await getTranslations("storageBreakdown");
  const result = await (await createClient()).rpc("workspace_storage_breakdown", { p_org: org });
  const rows = breakdown.safeParse(result.error ? null : result.data);
  if (!rows.success)
    return (
      <p role="status" className="mt-3 text-sm text-muted">
        {t("unavailable")}
      </p>
    );
  return (
    <section className="mt-4 space-y-2">
      <h3 className="text-sm font-medium">{t("title")}</h3>
      {rows.data.length ? (
        <ul className="divide-y divide-border text-sm">
          {rows.data.map((row) => (
            <li key={row.kind} className="flex flex-wrap justify-between gap-2 py-2">
              <span>{t(`kinds.${row.kind}`)}</span>
              <span className="tabular text-muted">
                {t("files", { count: row.files, formatted: formatNumber(row.files, locale) })} ·{" "}
                {formatBytes(row.bytes)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t("empty")}</p>
      )}
      <p className="text-xs text-muted">{t("note")}</p>
    </section>
  );
}
