"use client";

import { Copy, MoreHorizontal, Trash2, UserPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { DropdownMenu, Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { formatDate } from "@/lib/utils";
import {
  createDepartment,
  deleteTeam,
  inviteMember,
  reassignRecords,
  revokeInvitation,
  saveTeam,
  updateMember,
} from "./actions";

export type MemberRow = {
  membership_id: string;
  user_id: string;
  name: string;
  email: string;
  role_id: string;
  role_name: string;
  team_id: string | null;
  team_name: string | null;
  status: string;
  joined_at: string | null;
  job_title: string | null;
  manageable: boolean;
};

export function InviteButton({ roles, teams, disabled }: { roles: Option[]; teams: Option[]; disabled?: boolean }) {
  const t = useTranslations("team");
  const tc = useTranslations("common");
  const ta = useTranslations("auth");
  const [open, setOpen] = useState(false);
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
        {t("invite")}
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={t("invite")}
        footer={
          link ? (
            <Button onClick={() => setOpen(false)}>{tc("close")}</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {tc("cancel")}
              </Button>
              <Button type="submit" form="invite-form" loading={pending}>
                {tc("send")}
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
            <FormField label={tc("email")} required className="sm:col-span-2">
              <Input name="email" type="email" dir="ltr" />
            </FormField>
            <FormField label={ta("fullName")} className="sm:col-span-2">
              <Input name="full_name" />
            </FormField>
            <FormField label={t("role")} required>
              <Select name="role_id" options={roles} />
            </FormField>
            <FormField label={t("team")}>
              <Select name="team_id" options={teams} placeholder="—" />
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
}: {
  members: MemberRow[];
  roles: Option[];
  teams: Option[];
  activeMembers: Option[];
}) {
  const t = useTranslations("team");
  const tc = useTranslations("common");
  const locale = useLocale();
  const { run, pending } = useAction();
  const [editing, setEditing] = useState<MemberRow | null>(null);
  const [reassigning, setReassigning] = useState<MemberRow | null>(null);
  const [entities, setEntities] = useState<string[]>(["leads", "contacts", "companies", "deals", "activities"]);

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-surface-muted/60 text-xs text-muted">
            <tr>
              <th scope="col" className="px-4 py-2 text-start font-medium">
                {tc("name")}
              </th>
              <th scope="col" className="px-4 py-2 text-start font-medium">
                {t("role")}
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
              <th scope="col" className="w-12" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {members.map((m) => (
              <tr key={m.membership_id}>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <Avatar name={m.name} />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{m.name}</p>
                      <p className="truncate text-xs text-muted" dir="ltr">
                        {m.email}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-2.5">{m.role_name}</td>
                <td className="px-4 py-2.5 text-muted">{m.team_name ?? "—"}</td>
                <td className="px-4 py-2.5">
                  <StatusBadge status={m.status} label={m.status === "active" ? tc("active") : tc("inactive")} />
                </td>
                <td className="px-4 py-2.5 text-muted">{formatDate(m.joined_at, locale)}</td>
                <td className="px-2 py-2.5">
                  {m.manageable ? (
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
                                window.confirm(tc("areYouSure")) &&
                                void run(() => updateMember(m.membership_id, { status: "deactivated" })),
                            }
                          : {
                              label: t("activate"),
                              onSelect: () => void run(() => updateMember(m.membership_id, { status: "active" })),
                            },
                      ]}
                    />
                  ) : null}
                </td>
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
              {["leads", "contacts", "companies", "deals", "activities"].map((e) => (
                <Checkbox
                  key={e}
                  label={e}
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

export function RevokeInvitationButton({ id }: { id: string }) {
  const t = useTranslations("team");
  const { run, pending } = useAction();
  return (
    <Button size="xs" variant="ghost" loading={pending} onClick={() => void run(() => revokeInvitation(id))}>
      {t("revoke")}
    </Button>
  );
}

export function TeamsManager({
  teams,
  members,
  canManage,
}: {
  teams: { id: string; name: string; description: string | null; leader_id: string | null; count: number }[];
  members: Option[];
  canManage: boolean;
}) {
  const t = useTranslations("team");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [dept, setDept] = useState("");
  return (
    <div className="space-y-4">
      {canManage ? (
        <form
          className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            void run(() => saveTeam({ name: f.get("name"), leader_id: f.get("leader_id") }), {
              onSuccess: () => form.reset(),
            });
          }}
        >
          <FormField label={t("newTeam")} required>
            <Input name="name" />
          </FormField>
          <FormField label={t("leader")}>
            <Select name="leader_id" options={members} placeholder="—" />
          </FormField>
          <Button type="submit" loading={pending}>
            {tc("add")}
          </Button>
        </form>
      ) : null}
      <ul className="divide-y divide-border border-t border-border">
        {teams.map((team) => (
          <li key={team.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <p className="text-sm font-medium">{team.name}</p>
              <p className="text-xs text-muted">
                {t("leader")}: {members.find((m) => m.value === team.leader_id)?.label ?? "—"} · {team.count}
              </p>
            </div>
            {canManage ? (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={tc("delete")}
                onClick={() => window.confirm(tc("areYouSure")) && void run(() => deleteTeam(team.id))}
              >
                <Trash2 />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {canManage ? (
        <form
          className="flex gap-2 border-t border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => createDepartment(dept), { onSuccess: () => setDept("") });
          }}
        >
          <Input
            value={dept}
            onChange={(e) => setDept(e.target.value)}
            placeholder={t("newDepartment")}
            aria-label={t("newDepartment")}
          />
          <Button type="submit" variant="outline" disabled={!dept.trim()}>
            {tc("add")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
