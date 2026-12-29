"use client";

import { Copy, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/controls";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { connectMetaPage, deleteMetaPage, toggleMetaPage, toggleWebForm } from "./actions";

export function CopyField({ value, label }: { value: string; label: string }) {
  const tc = useTranslations("common");
  return (
    <div className="flex gap-2">
      <Input readOnly value={value} dir="ltr" className="font-mono text-xs" aria-label={label} />
      <Button
        variant="outline"
        size="icon"
        aria-label={tc("copy")}
        onClick={() => {
          void navigator.clipboard.writeText(value);
          toast.success(tc("copied"));
        }}
      >
        <Copy />
      </Button>
    </div>
  );
}

export function FormToggle({
  id,
  name,
  active,
  disabled,
}: {
  id: string;
  name: string;
  active: boolean;
  disabled: boolean;
}) {
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <Switch
      checked={active}
      disabled={disabled || pending}
      onCheckedChange={(v) => void run(() => toggleWebForm(id, v))}
      aria-label={`${tc("active")}: ${name}`}
    />
  );
}

export function MetaPageRow({
  id,
  name,
  pageId,
  active,
  canManage,
}: {
  id: string;
  name: string | null;
  pageId: string;
  active: boolean;
  canManage: boolean;
}) {
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium break-words">
          <bdi>{name ?? pageId}</bdi>
        </p>
        <p className="font-mono text-xs text-muted">{pageId}</p>
      </div>
      <Switch
        checked={active}
        disabled={!canManage || pending}
        onCheckedChange={(v) => void run(() => toggleMetaPage(id, v))}
        aria-label={tc("active")}
      />
      {canManage ? (
        <ConfirmDialog
          destructive
          title={tc("areYouSure")}
          body={`${name ?? pageId}. ${tc("cannotUndo")}`}
          confirmLabel={tc("delete")}
          cancelLabel={tc("cancel")}
          trigger={
            <Button size="icon-sm" variant="ghost" aria-label={tc("delete")} disabled={pending}>
              <Trash2 />
            </Button>
          }
          onConfirm={() => run(() => deleteMetaPage(id))}
        />
      ) : null}
    </li>
  );
}

export function MetaConnectForm({ owners, campaigns }: { owners: Option[]; campaigns: Option[] }) {
  const t = useTranslations("marketing");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <form
      className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        void run(
          () =>
            connectMetaPage({
              page_id: f.get("page_id"),
              page_name: f.get("page_name"),
              access_token: f.get("access_token"),
              form_ids: f.get("form_ids"),
              default_owner_id: f.get("default_owner_id"),
              campaign_id: f.get("campaign_id"),
            }),
          { onSuccess: () => form.reset() },
        );
      }}
    >
      <FormField label={t("pageId")} required>
        <Input name="page_id" inputMode="numeric" dir="ltr" />
      </FormField>
      <FormField label={tc("name")}>
        <Input name="page_name" />
      </FormField>
      <FormField label={t("pageToken")} required className="sm:col-span-2">
        <Input name="access_token" type="password" autoComplete="off" dir="ltr" />
      </FormField>
      <FormField label={t("formIds")} className="sm:col-span-2">
        <Input name="form_ids" dir="ltr" />
      </FormField>
      <FormField label={tc("owner")}>
        <Select name="default_owner_id" options={owners} placeholder="—" />
      </FormField>
      <FormField label={t("campaigns")}>
        <Select name="campaign_id" options={campaigns} placeholder="—" />
      </FormField>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={pending}>
          {t("connectPage")}
        </Button>
      </div>
    </form>
  );
}
