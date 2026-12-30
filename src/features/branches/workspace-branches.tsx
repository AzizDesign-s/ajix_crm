"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Building2, Globe2, MapPin, Pencil, UserCog, UserPlus } from "lucide-react";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Figures } from "@/components/ui/figures";
import { FormField } from "@/components/ui/form-field";
import { ConfirmDialog, Sheet } from "@/components/ui/overlay";
import { SectionHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import { cn, formatNumber } from "@/lib/utils";
import { mutateWorkspaceBranch } from "./actions";
import { BranchForm } from "./branch-form";
import type { BranchLeadCounts } from "./branch-lead-counts";
import type { BranchMembershipSummary } from "./branch-membership-summary";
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

export function WorkspaceBranches({
  branches,
  members,
  canManage,
  canManageHours,
  summary,
  leadSummary,
  timezone,
}: {
  branches: Branch[];
  members: BranchMember[];
  canManage: boolean;
  canManageHours: boolean;
  summary: BranchMembershipSummary | null;
  leadSummary?: BranchLeadCounts;
  timezone: string;
}) {
  const t = useTranslations("workspaceBranches");
  const tc = useTranslations("common");
  const locale = useLocale();
  const { run, pending } = useAction();
  const [editing, setEditing] = useState<Branch | null>(null);
  const people = new Map((summary?.branches ?? []).map((row) => [row.branchId, row.activeMembers]));
  const leads = new Map((leadSummary?.branches ?? []).map((row) => [row.branchId, row.activeLeads + row.ownerLeads]));
  const owners = new Map((leadSummary?.branches ?? []).map((row) => [row.branchId, row.ownerLeads]));
  const managers = new Map(members.map((member) => [member.user_id, member.name]));
  const active = branches.filter((branch) => !branch.archived_at);
  const ordered = [...active, ...branches.filter((branch) => branch.archived_at)];
  const count = (value: number | undefined) => (value === undefined ? "—" : formatNumber(value, locale));
  return (
    <section>
      <SectionHeader
        title={t("directory")}
        actions={
          canManage && active.length ? (
            <AssignEmployee active={active} members={members.filter((member) => member.manageable)} />
          ) : null
        }
      />
      {!ordered.length ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState
            title={t("empty")}
            body={t("emptyBody")}
            action={
              canManage ? (
                <Link href="/app/branches?new=branch" className={buttonClass("primary")}>
                  {t("new")}
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {ordered.map((branch) => {
            const manager = branch.manager_user_id ? managers.get(branch.manager_user_id) : undefined;
            return (
              <li
                key={branch.id}
                className={cn(
                  "flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-surface p-5 shadow-xs",
                  branch.archived_at && "border-dashed bg-surface-muted/40 shadow-none",
                )}
              >
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden
                    className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-soft-foreground"
                  >
                    <Building2 className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base leading-6 font-semibold break-words">
                      <bdi>{branch.name}</bdi>
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge>
                        <bdi>{branch.code}</bdi>
                      </Badge>
                      <StatusBadge
                        status={branch.archived_at ? "archived" : "active"}
                        label={t(branch.archived_at ? "archived" : "active")}
                      />
                    </div>
                  </div>
                </div>
                {people.has(branch.id) || leads.has(branch.id) ? (
                  <Figures
                    items={[
                      ...(people.has(branch.id) ? [{ label: t("members"), value: count(people.get(branch.id)) }] : []),
                      ...(leads.has(branch.id) ? [{ label: t("leads"), value: count(leads.get(branch.id)) }] : []),
                    ]}
                  />
                ) : null}
                {owners.get(branch.id) ? (
                  <p className="-mt-2 text-xs text-muted">{t("ownerLeads", { count: owners.get(branch.id) ?? 0 })}</p>
                ) : null}
                <ul className="space-y-2 text-sm text-muted [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&>li]:flex [&>li]:gap-2">
                  {manager ? (
                    <li>
                      <UserCog aria-hidden />
                      <span className="min-w-0">
                        {t("manager")}: <bdi className="font-medium text-foreground">{manager}</bdi>
                      </span>
                    </li>
                  ) : null}
                  {branch.address ? (
                    <li>
                      <MapPin aria-hidden />
                      <bdi className="min-w-0 break-words">{branch.address}</bdi>
                    </li>
                  ) : null}
                  <li>
                    <Globe2 aria-hidden />
                    <bdi className="min-w-0 break-words">{branch.timezone}</bdi>
                  </li>
                </ul>
                <WorkspaceBranchHours
                  key={branch.id + ":" + branch.updated_at}
                  id={branch.id}
                  revision={branch.updated_at}
                  raw={branch.business_hours}
                  writable={canManageHours && !branch.archived_at}
                />
                {canManage ? (
                  <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-4">
                    {!branch.archived_at ? (
                      <Button size="sm" variant="outline" onClick={() => setEditing(branch)}>
                        <Pencil aria-hidden />
                        {t("edit")}
                      </Button>
                    ) : null}
                    <ConfirmDialog
                      trigger={
                        <Button size="sm" variant="ghost" disabled={pending}>
                          {branch.archived_at ? t("restore") : t("archive")}
                        </Button>
                      }
                      title={branch.archived_at ? t("restore") : t("archive")}
                      body={branch.archived_at ? t("confirmRestore") : t("confirmArchive")}
                      confirmLabel={branch.archived_at ? t("restore") : t("archive")}
                      cancelLabel={tc("cancel")}
                      onConfirm={() =>
                        run(() =>
                          mutateWorkspaceBranch({
                            kind: "archive",
                            id: branch.id,
                            archived: !branch.archived_at,
                            confirmed: true,
                          }),
                        )
                      }
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <Sheet
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={t("edit")}
        description={editing ? <bdi>{editing.name}</bdi> : undefined}
      >
        {editing ? (
          <BranchForm
            key={editing.id}
            branch={editing}
            members={members}
            timezone={timezone}
            onSaved={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </section>
  );
}

function AssignEmployee({ active, members }: { active: Branch[]; members: BranchMember[] }) {
  const t = useTranslations("workspaceBranches");
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [member, setMember] = useState("");
  const [branch, setBranch] = useState("");
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={t("assignment")}
      description={t("noScope")}
      trigger={
        <Button variant="outline" size="sm">
          <UserPlus aria-hidden />
          {t("placeEmployee")}
        </Button>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => mutateWorkspaceBranch({ kind: "assign", membershipId: member, branchId: branch || null }), {
            onSuccess: () => {
              setMember("");
              setBranch("");
              setOpen(false);
            },
          });
        }}
      >
        <FormField label={t("employee")} required>
          <Select
            placeholder={t("chooseEmployee")}
            options={members.map((item) => ({ value: item.id, label: item.name }))}
            value={member}
            onChange={(event) => {
              setMember(event.target.value);
              setBranch(members.find((item) => item.id === event.target.value)?.branch_id ?? "");
            }}
          />
        </FormField>
        <FormField label={t("branch")}>
          <Select
            placeholder={t("none")}
            options={active.map((item) => ({ value: item.id, label: item.name }))}
            value={branch}
            onChange={(event) => setBranch(event.target.value)}
          />
        </FormField>
        <Button type="submit" loading={pending} disabled={!member}>
          {t("assign")}
        </Button>
      </form>
    </Sheet>
  );
}
