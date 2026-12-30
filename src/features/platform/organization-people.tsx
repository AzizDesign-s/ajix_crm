import { getTranslations } from "next-intl/server";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

type Member = {
  user_id: string;
  status: string;
  organization_roles: { name: string } | null;
};

/** The people of one customer, so support staff can see who a caller is. Names and contact details only. */
export async function OrganizationPeople({ orgId, locale }: { orgId: string; locale: string }) {
  const t = await getTranslations("admin");
  const tc = await getTranslations("common");
  const db = await createClient();
  const members = await db
    .from("organization_memberships")
    .select("user_id,status,organization_roles!organization_memberships_organization_id_role_id_fkey(name)")
    .eq("organization_id", orgId)
    .order("created_at")
    .limit(50);
  const rows = (members.data ?? []) as unknown as Member[];
  const profiles = rows.length
    ? await db
        .from("profiles")
        .select("id,full_name,email,phone")
        .in(
          "id",
          rows.map((row) => row.user_id),
        )
    : { data: [], error: null };
  const people = new Map((profiles.data ?? []).map((person) => [person.id as string, person]));
  const failed = members.error || profiles.error;
  return (
    <Card>
      <CardHeader title={t("people")} description={t("peopleHint")} />
      <CardBody>
        {failed ? (
          <p role="status" className="text-sm text-muted">
            {t("peopleError")}
          </p>
        ) : !rows.length ? (
          <p className="text-sm text-muted">{t("peopleNone")}</p>
        ) : (
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {rows.map((row) => {
              const person = people.get(row.user_id);
              return (
                <li
                  key={row.user_id}
                  className="flex min-w-0 items-start justify-between gap-3 border-b border-border py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      <bdi>{person?.full_name || person?.email || "—"}</bdi>
                    </p>
                    <p className="truncate text-13 text-muted">
                      <bdi>{[person?.email, person?.phone].filter(Boolean).join(" · ") || "—"}</bdi>
                    </p>
                  </div>
                  <div className="shrink-0 text-end">
                    <StatusBadge
                      status={row.status}
                      label={
                        row.status === "active"
                          ? tc("active")
                          : locale === "ar"
                            ? "غير نشط"
                            : row.status === "suspended"
                              ? "Suspended"
                              : "Not active"
                      }
                    />
                    <p className="mt-1 text-13 text-muted">
                      <bdi>{row.organization_roles?.name ?? "—"}</bdi>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
