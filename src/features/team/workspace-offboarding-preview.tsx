import { Link } from "@/i18n/navigation";
import { ClipboardList } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceOffboardingForm } from "./workspace-offboarding-form";
import { getAccessSummary } from "@/lib/auth/session";
import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";

type Person = { membership_id: string; user_id: string; name: string; status: string; manageable: boolean };
const entities = ["leads", "contacts", "companies", "deals", "activities"] as const;

const blockerSchema = z.object({
  owner: z.boolean(),
  quotations: z.number().int().nonnegative().nullable(),
  products: z.number().int().nonnegative().nullable(),
  campaigns: z.number().int().nonnegative().nullable(),
  webForms: z.number().int().nonnegative().nullable(),
  metaPages: z.number().int().nonnegative().nullable(),
});
const blockingCategories = [
  { key: "products", href: "/app/products" },
  { key: "campaigns", href: "/app/marketing?tab=campaigns" },
  { key: "webForms", href: "/app/marketing" },
  { key: "metaPages", href: "/app/marketing?tab=meta" },
] as const;
export async function WorkspaceOffboardingPreview({
  ctx,
  people,
  member,
  search,
  locale,
}: {
  ctx: WorkspaceContext;
  people: Person[];
  member: string | undefined;
  search: string;
  locale: string;
}) {
  const t = await getTranslations("offboardingPreview");
  const eligible = people.filter((p) => p.manageable && p.status === "active");
  if (!eligible.length) return null;
  const key = z.uuid().safeParse(member);
  const selected = key.success ? eligible.find((person) => person.membership_id === key.data) : undefined;
  const db = selected ? await createClient() : null;
  const counts =
    db && selected
      ? await Promise.all(
          entities.map(async (entity) => {
            if (!ctx.modules.includes(entity) || !can(ctx, entity + ".read"))
              return { entity, label: t(entity), count: null };
            let query = db
              .from(entity)
              .select("id", { head: true, count: "exact" })
              .eq("organization_id", ctx.organization.id)
              .eq("owner_id", selected.user_id)
              .is("deleted_at", null);
            query = entity === "activities" ? query.in("status", ["open", "in_progress"]) : query;
            const result = await query;
            return { entity, label: t(entity), count: result.error ? null : result.count };
          }),
        )
      : [];
  const admin = Boolean(selected && ctx.role?.is_superuser && canWrite(ctx, "team.manage"));
  const aal = admin ? (await getAccessSummary())?.aal : undefined;
  const blockersResult =
    admin && aal === "aal2" && db && selected
      ? await db.rpc("workspace_offboarding_blockers", { p_org: ctx.organization.id, p_member: selected.membership_id })
      : null;
  const parsed = blockerSchema.safeParse(blockersResult?.data);
  const blockers = blockersResult && !blockersResult.error && parsed.success ? parsed.data : null;
  const hasBlockers = blockers && (blockers.owner || blockingCategories.some(({ key }) => (blockers[key] ?? 0) > 0));
  const roster = people.filter((p) => p.status === "active" && p.membership_id !== selected?.membership_id);
  const licenses =
    admin && aal === "aal2" && db && roster.length
      ? await db
          .from("organization_memberships")
          .select("id")
          .eq("organization_id", ctx.organization.id)
          .eq("status", "active")
          .eq("license_key", "full")
          .in(
            "id",
            roster.map((p) => p.membership_id),
          )
      : null;
  const full = new Set((licenses?.data ?? []).map((item) => item.id));
  const options = roster.filter((p) => full.has(p.membership_id)).map((p) => ({ id: p.membership_id, name: p.name }));
  const format = new Intl.NumberFormat(locale);
  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <ClipboardList className="size-4" aria-hidden />
            {t("title")}
          </span>
        }
        description={t("description")}
      />
      <CardBody className="space-y-4">
        <form className="flex flex-wrap items-end gap-3" method="get">
          {search && <input type="hidden" name="q" value={search} />}
          <label className="grid min-w-48 flex-1 gap-1 text-sm">
            {t("member")}
            <select
              className="min-w-0 rounded-lg border border-border bg-surface px-3 py-2"
              name="offboarding"
              required
              defaultValue={selected?.membership_id ?? ""}
            >
              <option value="" disabled>
                {t("choose")}
              </option>
              {eligible.map((p) => (
                <option key={p.membership_id} value={p.membership_id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button className={buttonClass("outline")} type="submit">
            {t("preview")}
          </button>
        </form>
        {member && !selected ? (
          <p role="status" className="text-sm text-muted">
            {t("notAvailable")}
          </p>
        ) : null}
        {selected && (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {counts.map(({ entity, label, count }) => (
                <div key={entity} className="rounded-lg border border-border px-3 py-2">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="mt-1 text-sm font-semibold">
                    {count === null ? t("unavailable") : format.format(count)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-xs leading-relaxed text-muted">{t("visibility")}</p>
            {blockers && (
              <div className="space-y-3 rounded-lg border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{t("pendingQuotations")}</span>
                  <span className="font-semibold">
                    {blockers.quotations === null ? t("unavailable") : format.format(blockers.quotations)}
                  </span>
                  {blockers.quotations !== null && blockers.quotations > 0 && (
                    <Link className="text-sm text-primary underline" href={`/app/quotations?owner=${selected.user_id}`}>
                      {t("review")}
                    </Link>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-muted">{t("quotationTransferNote")}</p>
                <h3 className="text-sm font-medium">{t("blockingOwnership")}</h3>
                <dl className="space-y-2">
                  {blockingCategories.map(({ key, href }) => (
                    <div key={key} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <dt className="text-muted">{t(key)}</dt>
                      <dd className="font-semibold">
                        {blockers[key] === null ? t("unavailable") : format.format(blockers[key])}
                      </dd>
                      {blockers[key] !== null && blockers[key] > 0 && (
                        <Link className="text-primary underline" href={href}>
                          {t("review")}
                        </Link>
                      )}
                    </div>
                  ))}
                </dl>
                {blockers.owner && (
                  <p role="alert" className="text-sm text-danger">
                    {t("ownerBlocker")}
                  </p>
                )}
                {hasBlockers && (
                  <p role="alert" className="text-sm text-danger">
                    {t("resolveBlockers")}
                  </p>
                )}
                <p className="text-xs leading-relaxed text-muted">{t("blockersVisibility")}</p>
              </div>
            )}
            {admin &&
              (aal === "aal2" ? (
                blockers ? (
                  !hasBlockers && <WorkspaceOffboardingForm member={selected.membership_id} options={options} />
                ) : (
                  <p role="alert" className="text-sm text-danger">
                    {t("blockersUnavailable")}
                  </p>
                )
              ) : (
                <p className="text-sm text-muted">{t("mfaNeeded")}</p>
              ))}
          </>
        )}
      </CardBody>
    </Card>
  );
}
