import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { saveAnnouncement } from "@/features/platform/actions";
import { AnnouncementControls } from "@/features/platform/components";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("announcements") };
}

export default async function AnnouncementsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requirePlatform("announcements.manage");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const [{ data: rows }, { data: orgs }] = await Promise.all([
    supabase
      .from("platform_announcements")
      .select("id, title, body, kind, audience, is_published, starts_at, ends_at, organizations(name)")
      .order("created_at", { ascending: false }),
    supabase.from("organizations").select("id, name").order("name").limit(1000),
  ]);
  async function create(values: Record<string, unknown>) {
    "use server";
    return saveAnnouncement(values);
  }
  return (
    <>
      <PageHeader title={tn("announcements")} />
      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <Card>
          <ul className="divide-y divide-border">
            {(rows ?? []).length === 0 ? (
              <li className="px-5 py-10 text-center text-sm text-muted">{tc("noData")}</li>
            ) : null}
            {(rows ?? []).map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {a.title} <Badge tone={a.kind === "maintenance" ? "amber" : "blue"}>{a.kind}</Badge>
                  </p>
                  <p className="line-clamp-2 text-xs text-muted">{a.body}</p>
                  <p className="text-2xs text-muted">
                    {a.audience === "global"
                      ? t("global")
                      : (a.organizations as unknown as { name: string } | null)?.name}{" "}
                    · {formatDateTime(a.starts_at, locale)}
                    {a.ends_at ? ` → ${formatDateTime(a.ends_at, locale)}` : ""}
                  </p>
                </div>
                <AnnouncementControls id={a.id} published={a.is_published} />
              </li>
            ))}
          </ul>
        </Card>
        <RecordForm
          schema="announcement"
          sections={[
            {
              title: t("announcementNew"),
              fields: [
                { name: "title", label: tc("name"), required: true, span: 2 },
                { name: "body", label: tc("description"), type: "textarea", required: true, span: 2 },
                {
                  name: "kind",
                  label: t("kind"),
                  type: "select",
                  required: true,
                  options: ["general", "maintenance", "subscription", "feature"].map((k) => ({ value: k, label: k })),
                },
                {
                  name: "audience",
                  label: t("audience"),
                  type: "select",
                  required: true,
                  options: [
                    { value: "global", label: t("global") },
                    { value: "organization", label: t("organization") },
                  ],
                },
                {
                  name: "organization_id",
                  label: t("organization"),
                  type: "select",
                  options: (orgs ?? []).map((o) => ({ value: o.id, label: o.name })),
                  showWhen: { field: "audience", in: ["organization"] },
                  span: 2,
                },
                { name: "starts_at", label: t("startsAt"), type: "datetime" },
                { name: "ends_at", label: t("endsAt"), type: "datetime" },
                { name: "is_published", label: t("publishNow"), type: "checkbox", span: 2 },
              ],
            },
          ]}
          defaultValues={{ kind: "general", audience: "global", is_published: false }}
          action={create}
          submitLabel={tc("create")}
        />
      </div>
    </>
  );
}
