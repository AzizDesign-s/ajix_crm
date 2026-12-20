import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { OrganizationInviteReissueControl } from "./organization-invite-reissue-control";
import { OrganizationInviteRevokeControl } from "./organization-invite-revoke-control";
import { canManagePendingInvites, pendingInviteList } from "./organization-invite-revoke-model";

export async function OrganizationPendingInvites({
  org,
  locale,
  allowReissue,
}: {
  org: string;
  locale: string;
  allowReissue: boolean;
}) {
  const c =
    locale === "ar"
      ? {
          title: "الدعوات المعلقة",
          hint: "آخر 20 دعوة معلقة غير منتهية الصلاحية. لا تُعرض عناوين البريد الإلكتروني.",
          verify: "يلزم التحقق بخطوتين لإدارة الدعوات المعلقة.",
          failed: "تعذّر تحميل الدعوات.",
          empty: "لا توجد دعوات معلقة.",
          created: "أُرسلت",
          expiry: "تنتهي",
        }
      : {
          title: "Pending organization invitations",
          hint: "Latest 20 unexpired invitations. Email addresses are not shown.",
          verify: "Verify two-step authentication to manage pending invitations.",
          failed: "Couldn't load invitations.",
          empty: "No outstanding invitations.",
          created: "Invited",
          expiry: "Expires",
        };

  const verified = canManagePendingInvites((await getAccessSummary())?.aal);
  const result = verified
    ? await (await createClient()).rpc("platform_pending_organization_invites", { p_org: org })
    : null;
  const rows = pendingInviteList.safeParse(result?.error ? undefined : result?.data);
  return (
    <section className="space-y-2 border-t border-border pt-3">
      <h3 className="text-sm font-semibold">{c.title}</h3>
      <p className="text-xs text-muted">{c.hint}</p>
      {!verified ? (
        <p className="text-sm text-muted">{c.verify}</p>
      ) : !rows.success ? (
        <p role="alert" className="text-sm text-danger">
          {c.failed}
        </p>
      ) : rows.data.length === 0 ? (
        <p className="text-sm text-muted">{c.empty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.data.map((row) => (
            <li key={row.invite_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <p className="text-sm font-medium">
                  {row.role_name} · <bdi dir="ltr">{row.recipient_hint}</bdi>
                </p>
                <p className="text-xs text-muted">
                  {c.created}: {formatDateTime(row.created_at, locale)} · {c.expiry}:{" "}
                  {formatDateTime(row.expires_at, locale)}
                </p>
              </div>
              {allowReissue ? (
                <OrganizationInviteReissueControl
                  org={org}
                  invite={row.invite_id}
                  locale={locale}
                  recipient={row.recipient_hint}
                />
              ) : null}
              <OrganizationInviteRevokeControl
                org={org}
                invite={row.invite_id}
                locale={locale}
                recipient={row.recipient_hint}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
