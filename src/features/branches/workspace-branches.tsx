"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { TIMEZONES } from "@/config/site";
import { useAction } from "@/hooks/use-action";
import type { BranchLeadCounts } from "./branch-lead-counts";
import type { BranchMembershipSummary } from "./branch-membership-summary";
import { mutateWorkspaceBranch } from "./actions";
import { WorkspaceBranchHours } from "./workspace-branch-hours";

export type Branch = {
  id: string;
  code: string;
  name: string;
  address: string | null;
  timezone: string;
  manager_user_id: string | null;
  archived_at: string | null;
  updated_at: string;
  business_hours: unknown;
};
export type BranchMember = { id: string; user_id: string; name: string; branch_id: string | null; manageable: boolean };
const blank = (timezone: string) => ({
  id: null as string | null,
  code: "",
  name: "",
  address: "",
  timezone,
  manager: "",
});

export function WorkspaceBranches({
  branches,
  members,
  canManage,
  canManageHours,
  summary,
  leadSummary,
  leadSummaryError,
  timezone,
}: {
  branches: Branch[];
  members: BranchMember[];
  canManage: boolean;
  canManageHours: boolean;
  summary: BranchMembershipSummary | null;
  leadSummary?: BranchLeadCounts;
  leadSummaryError?: boolean;
  timezone: string;
}) {
  const t = useTranslations("workspaceBranches");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [draft, setDraft] = useState(blank(timezone));
  const [member, setMember] = useState("");
  const [branch, setBranch] = useState("");
  const counts = new Map((summary?.branches ?? []).map((row) => [row.branchId, row.activeMembers]));
  const leadsByBranch = new Map((leadSummary?.branches ?? []).map((r) => [r.branchId, r.activeLeads]));
  const active = branches.filter((b) => !b.archived_at);
  const updateDraft = (key: string, value: string) => setDraft((old) => ({ ...old, [key]: value }));
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader
          title={t("directory")}
          actions={
            canManage ? (
              <Button variant="outline" size="sm" onClick={() => setDraft(blank(timezone))}>
                {t("new")}
              </Button>
            ) : null
          }
        />
        <CardBody>
          <section className="mb-4 space-y-1 rounded-lg border border-border p-3">
            <h3 className="text-sm font-semibold">{t("membershipSummary")}</h3>
            {summary ? (
              <>
                <Badge>
                  {t(
                    summary.scope === "own"
                      ? "membershipOwn"
                      : summary.scope === "team"
                        ? "membershipTeam"
                        : "membershipAll",
                  )}
                </Badge>
                <p className="text-xs text-muted">{t("membershipHelp")}</p>
                {summary.unassigned !== null ? (
                  <p className="text-sm">{t("membershipUnassigned", { count: summary.unassigned })}</p>
                ) : null}
                {summary.hasMore ? <p className="text-xs text-muted">{t("membershipLimited")}</p> : null}
              </>
            ) : (
              <p role="status" className="text-xs text-muted">
                {t("membershipUnavailable")}
              </p>
            )}
          </section>
          {leadSummary || leadSummaryError ? (
            <section className="mb-4 space-y-1 rounded-lg border border-border p-3">
              <h3 className="text-sm font-semibold">{t("leadCountsTitle")}</h3>
              {leadSummary ? (
                <>
                  <Badge>
                    {t(
                      leadSummary.scope === "own"
                        ? "leadCountsOwn"
                        : leadSummary.scope === "team"
                          ? "leadCountsTeam"
                          : "leadCountsAll",
                    )}
                  </Badge>
                  <p className="text-xs text-muted">{t("leadCountsHint")}</p>
                  {leadSummary.unassigned !== null ? (
                    <p className="text-sm">{t("leadCountsUnassigned", { count: leadSummary.unassigned })}</p>
                  ) : null}
                  {leadSummary.hasMore ? <p className="text-xs text-muted">{t("leadCountsLimit")}</p> : null}
                </>
              ) : (
                <p role="status" className="text-xs text-muted">
                  {t("leadCountsUnavailable")}
                </p>
              )}
            </section>
          ) : null}
          {!branches.length ? (
            <p className="text-sm text-muted">{t("empty")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {branches.map((b) => (
                <li key={b.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium break-words">
                      {b.name} <Badge>{b.code}</Badge>
                    </p>
                    <p className="text-xs text-muted">
                      {b.timezone} · {b.archived_at ? t("archived") : t("active")}
                    </p>
                    {counts.has(b.id) ? (
                      <p className="text-sm">{t("membershipCount", { count: counts.get(b.id)! })}</p>
                    ) : null}
                    {leadsByBranch.has(b.id) ? (
                      <p className="text-sm">{t("leadCount", { count: leadsByBranch.get(b.id)! })}</p>
                    ) : null}
                    {b.address ? <p className="text-xs break-words text-muted">{b.address}</p> : null}
                  </div>
                  {canManage ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {!b.archived_at ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setDraft({
                              id: b.id,
                              code: b.code,
                              name: b.name,
                              address: b.address ?? "",
                              timezone: b.timezone,
                              manager: b.manager_user_id ?? "",
                            })
                          }
                        >
                          {t("edit")}
                        </Button>
                      ) : null}
                      <ConfirmDialog
                        trigger={
                          <Button size="sm" variant="outline" disabled={pending}>
                            {b.archived_at ? t("restore") : t("archive")}
                          </Button>
                        }
                        title={b.archived_at ? t("restore") : t("archive")}
                        body={b.archived_at ? t("confirmRestore") : t("confirmArchive")}
                        confirmLabel={b.archived_at ? t("restore") : t("archive")}
                        cancelLabel={tc("cancel")}
                        onConfirm={() =>
                          run(() =>
                            mutateWorkspaceBranch({
                              kind: "archive",
                              id: b.id,
                              archived: !b.archived_at,
                              confirmed: true,
                            }),
                          )
                        }
                      />
                    </div>
                  ) : null}
                  <WorkspaceBranchHours
                    key={b.id + ":" + b.updated_at}
                    id={b.id}
                    revision={b.updated_at}
                    timezone={b.timezone}
                    raw={b.business_hours}
                    writable={canManageHours && !b.archived_at}
                  />
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
      {canManage ? (
        <div className="space-y-4">
          <Card>
            <CardHeader title={draft.id ? t("edit") : t("new")} />
            <CardBody>
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(() => mutateWorkspaceBranch({ ...draft, manager: draft.manager || null, kind: "save" }), {
                    onSuccess: () => setDraft(blank(timezone)),
                  });
                }}
              >
                <FormField label={t("name")} required>
                  <Input value={draft.name} maxLength={120} onChange={(e) => updateDraft("name", e.target.value)} />
                </FormField>
                <FormField label={t("code")} required>
                  <Input value={draft.code} maxLength={24} onChange={(e) => updateDraft("code", e.target.value)} />
                </FormField>
                <FormField label={t("address")}>
                  <Textarea
                    rows={2}
                    value={draft.address}
                    maxLength={500}
                    onChange={(e) => updateDraft("address", e.target.value)}
                  />
                </FormField>
                <FormField label={t("timezone")} required>
                  <Select
                    options={[...new Set([draft.timezone, ...TIMEZONES])].map((z) => ({ value: z, label: z }))}
                    value={draft.timezone}
                    onChange={(e) => updateDraft("timezone", e.target.value)}
                  />
                </FormField>
                <FormField label={t("manager")}>
                  <Select
                    placeholder={t("none")}
                    options={members.map((m) => ({ value: m.user_id, label: m.name }))}
                    value={draft.manager}
                    onChange={(e) => updateDraft("manager", e.target.value)}
                  />
                </FormField>
                <Button
                  type="submit"
                  loading={pending}
                  disabled={draft.name.trim().length < 2 || draft.code.trim().length < 2}
                >
                  {t("save")}
                </Button>
              </form>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("assignment")} description={t("noScope")} />
            <CardBody>
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(() =>
                    mutateWorkspaceBranch({ kind: "assign", membershipId: member, branchId: branch || null }),
                  );
                }}
              >
                <FormField label={t("employee")} required>
                  <Select
                    placeholder={t("chooseEmployee")}
                    options={members.filter((m) => m.manageable).map((m) => ({ value: m.id, label: m.name }))}
                    value={member}
                    onChange={(e) => {
                      setMember(e.target.value);
                      setBranch(members.find((m) => m.id === e.target.value)?.branch_id ?? "");
                    }}
                  />
                </FormField>
                <FormField label={t("branch")}>
                  <Select
                    placeholder={t("none")}
                    options={active.map((b) => ({ value: b.id, label: b.name }))}
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  />
                </FormField>
                <Button type="submit" loading={pending} disabled={!member}>
                  {t("assign")}
                </Button>
              </form>
            </CardBody>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
