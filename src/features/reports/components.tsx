"use client";

import { Bookmark, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog, Popover } from "@/components/ui/overlay";
import { FilterSelect } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import { deleteView, saveView } from "./actions";

export function SaveViewButton({ entity, viewType }: { entity: string; viewType: "list" | "report" }) {
  const t = useTranslations("reports");
  const tc = useTranslations("common");
  const params = useSearchParams();
  const [name, setName] = useState("");
  const { run, pending } = useAction();
  return (
    <Popover
      align="end"
      className="w-72"
      trigger={
        <Button variant="outline" size="sm">
          <Bookmark />
          {t("saveView")}
        </Button>
      }
    >
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const query = Object.fromEntries([...params.entries()].filter(([k]) => !["page"].includes(k)));
          void run(() => saveView({ entity, name, query, view_type: viewType }), { onSuccess: () => setName("") });
        }}
      >
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={tc("name")}
          aria-label={tc("name")}
        />
        <Button type="submit" size="sm" loading={pending} disabled={!name.trim()}>
          {tc("save")}
        </Button>
      </form>
    </Popover>
  );
}

export function SavedViews({
  views,
  basePath,
}: {
  views: { id: string; name: string; query: Record<string, string> }[];
  basePath: string;
}) {
  const t = useTranslations("reports");
  const confirmText = useTranslations("confirmActions");
  const tc = useTranslations("common");
  const { run } = useAction();
  if (!views.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted">{t("savedViews")}:</span>
      {views.map((v) => (
        <span
          key={v.id}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5"
        >
          <Link href={`${basePath}?${new URLSearchParams(v.query).toString()}`} className="hover:text-primary">
            {v.name}
          </Link>
          <ConfirmDialog
            destructive
            title={confirmText("savedView.title", { name: v.name })}
            body={confirmText("savedView.body")}
            confirmLabel={tc("remove")}
            cancelLabel={tc("cancel")}
            trigger={
              <button type="button" aria-label={`${tc("remove")} ${v.name}`} className="text-subtle hover:text-danger">
                <X className="size-3" />
              </button>
            }
            onConfirm={() => run(() => deleteView(v.id))}
          />
        </span>
      ))}
    </div>
  );
}

export function ReportFilters({
  showOwner = true,
  showSource = true,
  showPipeline = true,
  owners,
  pipelines,
  sources,
}: {
  showOwner?: boolean;
  showSource?: boolean;
  showPipeline?: boolean;
  owners: { value: string; label: string }[];
  pipelines: { value: string; label: string }[];
  sources: { value: string; label: string }[];
}) {
  const tc = useTranslations("common");
  const td = useTranslations("deals");
  const tl = useTranslations("leads");
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    router.push(`${pathname}?${next.toString()}`);
  };
  const sel = (key: string, label: string, options: { value: string; label: string }[]) => (
    <FilterSelect
      aria-label={label}
      value={params.get(key) ?? ""}
      data-active={Boolean(params.get(key))}
      onChange={(e) => set(key, e.target.value)}
    >
      <option value="">{label}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </FilterSelect>
  );
  return (
    <div className="flex flex-wrap gap-2">
      {showOwner ? sel("owner", tc("owner"), owners) : null}
      {showPipeline ? sel("pipeline", td("pipeline"), pipelines) : null}
      {showSource ? sel("source", tl("source"), sources) : null}
    </div>
  );
}
