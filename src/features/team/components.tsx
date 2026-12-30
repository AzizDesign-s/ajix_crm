"use client";

import { useFormatLocale } from "@/components/format-locale";
import { Copy, MoreHorizontal, UserPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog, DropdownMenu, Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { Link } from "@/i18n/navigation";
import { useAction } from "@/hooks/use-action";
import { formatDate } from "@/lib/utils";
import { departmentAssignmentPatch } from "./employee-directory-model";
import { inviteMember, reassignRecords, resendInvitation, revokeInvitation, updateMember } from "./actions";

export type MemberRow = {
  membership_id: string;
  user_id: string;
  name: string;
  email: string;
  role_id: string;
  license_key?: "full" | "lite" | "billing" | null;
  role_name: string;
  team_id: string | null;
  team_name: string | null;
  department_id?: string | null;
  branch_id?: string | null;
  department_name?: string | null;
  branch_name?: string | null;
  status: string;
  joined_at: string | null;
  job_title: string | null;
  manageable: boolean;
};

export function InviteButton({ roles, teams, disabled }: { roles: Option[]; teams: Option[]; disabled?: boolean }) {
  const t = useTranslations("team");
  const locale = useLocale();
  const inviteTitle = locale === "ar" ? "دعوة موظف" : "Invite employee";
  const tc = useTranslations("common");
  const ta = useTranslations("auth");
  // The "Invite employee" shortcut opens the form straight away.
  const requested = useSearchParams().get("invite") === "1";
  const [open, setOpen] = useState(requested && !disabled);
  const [link, setLink] = useState<string | null>(null);
  const { run, pending } = useAction();
  return (
    <>
      <Button
        onClick={() => {
          setLink(null);
          setOpen(true);
        }}
        disabled={disabled}
      >
        <UserPlus />
        {inviteTitle}
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={inviteTitle}
        description={link ? undefined : t("inviteDescription")}
        footer={
          link ? (
            <Button onClick={() => setOpen(false)}>{tc("close")}</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {tc("cancel")}
              </Button>
              <Button type="submit" form="invite-form" loading={pending}>
                {t("sendInvitation")}
              </Button>
            </>
          )
        }
      >
        {link ? (
          <div className="space-y-3">
            <Alert tone="success">{t("inviteSent")}</Alert>
            <p className="text-sm text-muted">{t("inviteLink")}</p>
            <div className="flex gap-2">
              <Input readOnly value={link} dir="ltr" className="font-mono text-xs" aria-label={t("inviteLink")} />
              <Button
                variant="outline"
                size="icon"
                aria-label={tc("copy")}
                onClick={() => {
                  void navigator.clipboard.writeText(link);
                  toast.success(tc("copied"));
                }}
              >
                <Copy />
              </Button>
            </div>
          </div>
        ) : (
          <form
            id="invite-form"
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run(
                () =>
                  inviteMember({
                    email: f.get("email"),
                    full_name: f.get("full_name"),
                    role_id: f.get("role_id"),
                    team_id: f.get("team_id"),
                  }),
                {
                  onSuccess: (r) => setLink(r.link),
                  refresh: true,
                },
              );
            }}
          >
            <FormField label={ta("fullName")}>
              <Input name="full_name" autoComplete="off" />
            </FormField>
            <FormField label={tc("email")} required>
              <Input name="email" type="email" dir="ltr" autoComplete="off" required />
            </FormField>
            <FormField label={t("role")} required hint={t("inviteRoleHint")}>
              <Select name="role_id" options={roles} placeholder={t("chooseRole")} defaultValue="" required />
            </FormField>
            <FormField label={t("team")} hint={t("inviteTeamHint")}>
              <Select name="team_id" options={teams} placeholder={t("directoryUnassigned")} />
            </FormField>
          </form>
        )}
      </Modal>
    </>
  );
}

export function MembersTable({
  members,
  roles,
  teams,
  activeMembers,
  departments,
  detailIds = [],
  photos = {},
  view = "auto",
}: {
  members: MemberRow[];
  roles: Option[];
  teams: Option[];
  activeMembers: Option[];
  departments?: Option[];
  detailIds?: string[];
  photos?: Record<string, string>;
  view?: "auto" | "cards" | "table";
}) {
  const t = useTranslations("team");
  const employeeDetail = useTranslations("workspaceEmployeeDetail");
  const nav = useTranslations("nav");
  const detailMembers = new Set(detailIds);
  const tc = useTranslations("common");
  const confirmText = useTranslations("confirmActions");
  const formatLocale = useFormatLocale();
  const { run, pending } = useAction();
  const [editing, setEditing] = useState<MemberRow | null>(null);
  const [reassigning, setReassigning] = useState<MemberRow | null>(null);
  const [entities, setEntities] = useState<string[]>(["leads", "contacts", "companies", "deals", "activities"]);

  const memberIdentity = (m: MemberRow) => (
    <div className="flex items-center gap-3">
      <Avatar name={m.name} src={photos[m.user_id]} />
      <div className="min-w-0">
        {detailMembers.has(m.membership_id) ? (
          <Link
            href={"/app/team/" + m.membership_id}
            aria-label={employeeDetail("view") + ": " + m.name}
            className="block truncate font-medium text-primary hover:underline"
          >
            {m.name}
          </Link>
        ) : (
          <p className="truncate font-medium">{m.name}</p>
        )}
        <p className="truncate text-xs text-muted" dir="ltr">
          {m.email}
        </p>
      </div>
    </div>
  );
  const memberActions = (m: MemberRow) =>
    m.manageable && m.license_key === "full" && (m.status === "active" || m.status === "deactivated") ? (
      <DropdownMenu
        trigger={
          <Button size="icon-sm" variant="ghost" aria-label={tc("actions")}>
            <MoreHorizontal />
          </Button>
        }
        items={[
          { label: tc("edit"), onSelect: () => setEditing(m) },
          { label: t("reassign"), onSelect: () => setReassigning(m) },
          m.status === "active"
            ? {
                label: t("deactivate"),
                destructive: true,
                onSelect: () =>
                  window.confirm(`${tc("areYouSure")} ${confirmText("deactivate.body")}`) &&
                  void run(() => updateMember(m.membership_id, { status: "deactivated" })),
              }
            : {
                label: t("activate"),
                onSelect: () => void run(() => updateMember(m.membership_id, { status: "active" })),
              },
        ]}
      />
    ) : null;
  return (
    <>
      <ul
        className={
          view === "table" ? "hidden" : view === "auto" ? "grid gap-3 p-4 sm:hidden" : "grid gap-3 p-4 sm:grid-cols-2"
        }
      >
        {members.map((m) => (
          <li key={m.membership_id} className="min-w-0 rounded-lg border border-border bg-surface p-3">
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="min-w-0 flex-1">{memberIdentity(m)}</div>
              {memberActions(m)}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div className="min-w-0">
                <dt className="text-xs text-muted">{t("role")}</dt>
                <dd className="break-words">{m.role_name}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted">{employeeDetail("license")}</dt>
                <dd className="break-words">{m.license_key ? employeeDetail("licenses." + m.license_key) : "—"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted">{t("team")}</dt>
                <dd className="break-words">{m.team_name ?? t("directoryUnassigned")}</dd>
                {m.department_name ? (
                  <dd className="mt-1 text-xs text-muted">
                    {t("directoryDepartment")}: {m.department_name}
                  </dd>
                ) : null}
                {m.branch_name ? (
                  <dd className="mt-1 text-xs text-muted">
                    {t("directoryBranch")}: {m.branch_name}
                  </dd>
                ) : null}
              </div>
              <div>
                <dt className="mb-1 text-xs text-muted">{tc("status")}</dt>
                <dd>
                  <StatusBadge
                    status={m.status}
                    label={
                      m.status === "active"
                        ? t("directoryActive")
                        : m.status === "invited"
                          ? t("directoryInvited")
                          : t("directoryInactive")
                    }
                  />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{t("joined")}</dt>
                <dd>{formatDate(m.joined_at, formatLocale)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
      <div
        className={
          view === "cards" ? "hidden" : view === "auto" ? "hidden overflow-x-auto sm:block" : "overflow-x-auto"
        }
      >
        <table className="w-full text-sm">
          <thead className="bg-surface-muted/60 text-xs text-muted">
            <tr>
              <th scope="col" className="min-w-52 px-4 py-2 text-start font-medium">
                {tc("name")}
              </th>
              <th scope="col" className="px-4 py-2 text-start font-medium">
                {t("role")}
              </th>
              <th scope="col" className="px-4 py-2 text-start font-medium">
                {employeeDetail("license")}
              </th>
              <th scope="col" className="px-4 py-2 text-start font-medium">
                {t("team")}
              </th>
              <th scope="col" className="px-4 py-2 text-start font-medium">
                {tc("status")}
              </th>
              <th scope="col" className="px-4 py-2 text-start font-medium">
                {t("joined")}
              </th>
              <th scope="col" className="relative w-12">
                <span className="sr-only">{tc("actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {members.map((m) => (
              <tr key={m.membership_id}>
                <td className="px-4 py-2.5">{memberIdentity(m)}</td>
                <td className="px-4 py-2.5">{m.role_name}</td>
                <td className="px-4 py-2.5">{m.license_key ? employeeDetail("licenses." + m.license_key) : "—"}</td>
                <td className="px-4 py-2.5 text-muted">
                  <p>{m.team_name ?? "—"}</p>
                  {m.department_name ? (
                    <p className="mt-1 text-xs">
                      {t("directoryDepartment")}: {m.department_name}
                    </p>
                  ) : null}
                  {m.branch_name ? (
                    <p className="mt-1 text-xs">
                      {t("directoryBranch")}: {m.branch_name}
                    </p>
                  ) : null}
                </td>
                <td className="px-4 py-2.5">
                  <StatusBadge
                    status={m.status}
                    label={
                      m.status === "active"
                        ? t("directoryActive")
                        : m.status === "invited"
                          ? t("directoryInvited")
                          : t("directoryInactive")
                    }
                  />
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap text-muted">{formatDate(m.joined_at, formatLocale)}</td>
                <td className="px-2 py-2.5">{memberActions(m)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(editing)}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing?.name ?? ""}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>
              {tc("cancel")}
            </Button>
            <Button type="submit" form="member-form" loading={pending}>
              {tc("save")}
            </Button>
          </>
        }
      >
        {editing ? (
          <form
            id="member-form"
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run(
                () =>
                  updateMember(editing.membership_id, {
                    role_id: f.get("role_id"),
                    team_id: f.get("team_id") || null,
                    job_title: f.get("job_title") || null,
                    ...departmentAssignmentPatch(editing.department_id, f.get("department_id"), departments),
                  }),
                { onSuccess: () => setEditing(null) },
              );
            }}
          >
            <FormField label={t("role")}>
              <Select name="role_id" defaultValue={editing.role_id} options={roles} />
            </FormField>
            <FormField label={t("team")}>
              <Select name="team_id" defaultValue={editing.team_id ?? ""} options={teams} placeholder="—" />
            </FormField>
            {departments && editing.department_id !== undefined ? (
              <FormField label={t("directoryDepartment")}>
                <Select
                  name="department_id"
                  defaultValue={
                    editing.department_id && !departments.some((d) => d.value === editing.department_id)
                      ? "__keep"
                      : (editing.department_id ?? "")
                  }
                  options={[
                    ...(editing.department_id && !departments.some((d) => d.value === editing.department_id)
                      ? [{ value: "__keep", label: t("directoryKeepDepartment") }]
                      : []),
                    ...departments,
                  ]}
                  placeholder={t("directoryUnassigned")}
                />
              </FormField>
            ) : null}
            <FormField label={tc("jobTitle")}>
              <Input name="job_title" defaultValue={editing.job_title ?? ""} />
            </FormField>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(reassigning)}
        onOpenChange={(o) => !o && setReassigning(null)}
        title={t("reassign")}
        description={t("reassignHint")}
        footer={
          <>
            <Button variant="outline" onClick={() => setReassigning(null)}>
              {tc("cancel")}
            </Button>
            <Button type="submit" form="reassign-form" loading={pending}>
              {tc("apply")}
            </Button>
          </>
        }
      >
        {reassigning ? (
          <form
            id="reassign-form"
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const to = String(new FormData(e.currentTarget).get("to") ?? "");
              void run(() => reassignRecords(reassigning.user_id, to, entities), {
                onSuccess: () => setReassigning(null),
              });
            }}
          >
            <FormField label={t("reassignTo")} required>
              <Select name="to" options={activeMembers.filter((o) => o.value !== reassigning.user_id)} />
            </FormField>
            <div className="grid grid-cols-2 gap-2">
              {(["leads", "contacts", "companies", "deals", "activities"] as const).map((e) => (
                <Checkbox
                  key={e}
                  label={nav(e)}
                  checked={entities.includes(e)}
                  onCheckedChange={(v) => setEntities((list) => (v ? [...list, e] : list.filter((x) => x !== e)))}
                />
              ))}
            </div>
          </form>
        ) : null}
      </Modal>
    </>
  );
}

export function ResendInvitationButton({ id, email }: { id: string; email: string }) {
  const t = useTranslations("team");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<{ link: string; emailed: boolean } | null>(null);
  const { run, pending } = useAction();
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        // The new code replaces this row, so refresh only after the link has been shown.
        if (!next && sent) router.refresh();
      }}
      size="sm"
      title={t("resendTitle")}
      description={
        <>
          {t("resendNote")} <bdi dir="ltr">{email}</bdi>
        </>
      }
      trigger={
        <Button size="xs" variant="ghost">
          {t("resend")}
        </Button>
      }
      footer={
        sent ? undefined : (
          <Button
            loading={pending}
            onClick={() =>
              void run(() => resendInvitation(id), {
                onSuccess: setSent,
                refresh: false,
                successMessage: t("resendDone"),
              })
            }
          >
            {t("resend")}
          </Button>
        )
      }
    >
      {sent ? (
        <div className="space-y-3">
          <Alert tone={sent.emailed ? "success" : "warning"}>
            {t(sent.emailed ? "inviteEmailed" : "resendNotEmailed")}
          </Alert>
          <div className="flex gap-2">
            <Input readOnly value={sent.link} dir="ltr" className="font-mono text-xs" aria-label={t("resendLink")} />
            <Button
              variant="outline"
              size="icon"
              aria-label={tc("copy")}
              onClick={() =>
                navigator.clipboard.writeText(sent.link).then(
                  () => toast.success(tc("copied")),
                  () => toast.error(t("resendCopyFailed")),
                )
              }
            >
              <Copy />
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

export function RevokeInvitationButton({ id }: { id: string }) {
  const t = useTranslations("team");
  const confirmText = useTranslations("confirmActions");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <ConfirmDialog
      destructive
      title={confirmText("invitation.title")}
      body={confirmText("invitation.body")}
      confirmLabel={t("revoke")}
      cancelLabel={tc("cancel")}
      trigger={
        <Button size="xs" variant="ghost" loading={pending}>
          {t("revoke")}
        </Button>
      }
      onConfirm={() => run(() => revokeInvitation(id))}
    />
  );
}

import { changeWorkspaceTeam } from "./workspace-team-lifecycle-action";
type LifecycleTeam = {
  id: string;
  name: string;
  description: string | null;
  leader_id: string | null;
  archived_at: string | null;
  updated_at: string;
  count: number;
  leaderManageable?: boolean;
  editable?: boolean;
};
export function TeamsManager({
  teams,
  members,
  canManage,
}: {
  teams: LifecycleTeam[];
  members: Option[];
  canManage: boolean;
}) {
  const t = useTranslations("team"),
    tl = useTranslations("workspaceTeamLeadership"),
    tc = useTranslations("common"),
    change = useTranslations("workspaceTeamLifecycle");
  const [editing, setEditing] = useState<LifecycleTeam | null>(null),
    [pending, start] = useTransition();
  const [status, setStatus] = useState<
    "saved" | "invalid" | "stale" | "duplicate" | "in_use" | "target_in_use" | "unavailable" | null
  >(null);
  const router = useRouter();
  const submit = (input: unknown, done?: () => void) =>
    new Promise<boolean>((resolve) =>
      start(async () => {
        try {
          const result = await changeWorkspaceTeam(input);
          setStatus(result.status);
          if (result.status === "saved") {
            done?.();
            router.refresh();
          }
          resolve(result.status === "saved");
        } catch {
          setStatus("unavailable");
          resolve(false);
        }
      }),
    );
  return (
    <div className="space-y-4">
      {canManage ? (
        <form
          className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            void submit({ operation: "create", name: f.get("name"), description: f.get("description") }, () =>
              form.reset(),
            );
          }}
        >
          <div className="space-y-3">
            <FormField label={t("newTeam")} required>
              <Input name="name" required maxLength={80} dir="auto" disabled={pending} />
            </FormField>
            <FormField label={tc("description")}>
              <Textarea name="description" maxLength={300} rows={2} dir="auto" disabled={pending} />
            </FormField>
          </div>
          <Button type="submit" loading={pending}>
            {tc("add")}
          </Button>
        </form>
      ) : null}
      {status ? (
        <p role="status" className={status === "saved" ? "px-4 text-sm text-muted" : "px-4 text-sm text-danger"}>
          {change(status)}
        </p>
      ) : null}
      <ul className="divide-y divide-border border-t border-border">
        {teams.map((team) => (
          <li key={team.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium break-words">
                <bdi>{team.name}</bdi>
                {team.archived_at ? <span className="ms-2 text-xs text-muted">{change("archived")}</span> : null}
              </p>
              {team.description ? (
                <p className="mt-1 text-xs break-words text-muted" dir="auto">
                  {team.description}
                </p>
              ) : null}
              <p className="text-xs text-muted">
                {t("leader")}: {members.find((m) => m.value === team.leader_id)?.label ?? "—"} · {team.count}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!team.archived_at && team.leaderManageable ? (
                <Link href={"/app/team/leadership/" + team.id} className={buttonClass("outline", "sm")}>
                  {tl("title")}
                </Link>
              ) : null}
              {!team.archived_at && team.editable ? (
                <Button
                  variant="outline"
                  type="button"
                  size="sm"
                  disabled={pending}
                  onClick={() => {
                    setStatus(null);
                    setEditing(team);
                  }}
                >
                  {change("edit")}
                </Button>
              ) : null}
              {canManage ? (
                <ConfirmDialog
                  title={change(team.archived_at ? "restore" : "archive")}
                  body={change(team.archived_at ? "restoreConfirm" : "archiveConfirm")}
                  confirmLabel={change(team.archived_at ? "restore" : "archive")}
                  cancelLabel={tc("cancel")}
                  destructive={!team.archived_at}
                  trigger={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => setStatus(null)}
                    >
                      {change(team.archived_at ? "restore" : "archive")}
                    </Button>
                  }
                  onConfirm={() =>
                    submit({
                      operation: team.archived_at ? "restore" : "archive",
                      id: team.id,
                      expected: team.updated_at,
                    })
                  }
                >
                  {status && status !== "saved" ? (
                    <p role="status" className="text-sm text-danger">
                      {change(status)}
                    </p>
                  ) : null}
                </ConfirmDialog>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <Modal
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={change("edit")}
        description={change("editDescription")}
      >
        {editing ? (
          <form
            key={editing.id + ":" + editing.updated_at}
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void submit(
                {
                  operation: "edit",
                  id: editing.id,
                  expected: editing.updated_at,
                  name: f.get("name"),
                  description: f.get("description"),
                },
                () => setEditing(null),
              );
            }}
          >
            <FormField label={change("name")} required>
              <Input name="name" defaultValue={editing.name} required maxLength={80} disabled={pending} />
            </FormField>
            <FormField label={tc("description")}>
              <Textarea
                name="description"
                defaultValue={editing.description ?? ""}
                maxLength={300}
                rows={3}
                disabled={pending}
              />
            </FormField>
            {status && status !== "saved" ? (
              <p role="status" className="text-sm text-danger">
                {change(status)}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={pending}>
                {tc("cancel")}
              </Button>
              <Button type="submit" loading={pending}>
                {tc("save")}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
