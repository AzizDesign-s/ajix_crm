"use client";

import { Pin, PinOff, Star, StarOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { manageWorkspacePresets } from "./workspace-preset-action";
import type { PresetFailure, PresetKind, PresetList, PresetRequest } from "./workspace-preset-model";

type Audience = "organization" | "team" | "role";
type View = NonNullable<Extract<Awaited<ReturnType<typeof manageWorkspacePresets>>, { status: "ok" }>["view"]>;

/** Lists personal and shared presets, with default, pin and sharing controls. */
export function WorkspacePresetChoices({
  kind,
  scope,
  onLoad,
  onChange,
  report,
  renderShared,
}: {
  kind: PresetKind;
  scope: string;
  onLoad?: (view: View) => void;
  onChange?: (list: PresetList) => void;
  /** The report currently open, so it can be shared without saving it first. */
  report?: Extract<PresetRequest, { op: "shareReport" }>["settings"];
  renderShared?: (row: PresetList["shared"][number]) => ReactNode;
}) {
  const t = useTranslations("workspacePresets");
  const tc = useTranslations("common");
  const [list, setList] = useState<PresetList | null>(null);
  const [failure, setFailure] = useState<PresetFailure | null>(null);
  const [done, setDone] = useState(false);
  const [sharing, setSharing] = useState<string | null>(null);
  const [audience, setAudience] = useState<Audience>("organization");
  const [target, setTarget] = useState("");
  const [name, setName] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    let current = true;
    void manageWorkspacePresets(kind, scope, { op: "list" }).then(
      (result) => {
        if (!current) return;
        if (result.status === "ok" && result.list) setList(result.list);
        else setFailure("unavailable");
      },
      () => {
        if (current) setFailure("unavailable");
      },
    );
    return () => {
      current = false;
    };
  }, [kind, scope]);

  function send(request: PresetRequest) {
    setFailure(null);
    setDone(false);
    start(async () => {
      try {
        const result = await manageWorkspacePresets(kind, scope, request);
        if (result.status !== "ok") return setFailure(result.status === "none" ? "unavailable" : result.status);
        if (request.op === "load") {
          if (result.view) onLoad?.(result.view);
          return;
        }
        setSharing(null);
        setName("");
        setDone(true);
        const next = await manageWorkspacePresets(kind, scope, { op: "list" });
        if (next.status === "ok" && next.list) {
          setList(next.list);
          onChange?.(next.list);
        }
      } catch {
        setFailure("unavailable");
      }
    });
  }

  function choices(row: PresetList["own"][number]) {
    if (kind === "reports") return null;
    return (
      <>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || !row.available}
          onClick={() => send({ op: "load", id: row.id })}
        >
          {t("open")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending || (!row.available && !row.is_default)}
          onClick={() => send(row.is_default ? { op: "clear_default" } : { op: "default", id: row.id })}
        >
          {row.is_default ? <StarOff aria-hidden /> : <Star aria-hidden />}
          {t(row.is_default ? "clearDefault" : "makeDefault")}
        </Button>
        {kind !== "dashboard" ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={pending || (!row.available && !row.is_pinned)}
            onClick={() => send({ op: row.is_pinned ? "unpin" : "pin", id: row.id })}
          >
            {row.is_pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
            {t(row.is_pinned ? "unpin" : "pin")}
          </Button>
        ) : null}
      </>
    );
  }

  const options = audience === "team" ? list?.teams : audience === "role" ? list?.roles : null;
  const ready = audience === "organization" || Boolean(options?.some((option) => option.id === target));
  const shareForm = (submit: () => void, named: boolean) => (
    <form
      className="grid w-full gap-3 rounded-md border border-border p-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) submit();
      }}
    >
      {named ? (
        <FormField label={tc("name")} required>
          <Input value={name} maxLength={40} required onChange={(event) => setName(event.target.value)} />
        </FormField>
      ) : null}
      <FormField label={t("audience")} required>
        <Select
          value={audience}
          options={(["organization", "team", "role"] as const).map((value) => ({ value, label: t(value) }))}
          onChange={(event) => {
            setAudience(event.target.value as Audience);
            setTarget("");
          }}
        />
      </FormField>
      {options ? (
        <FormField label={t(audience)} required>
          <Select
            value={target}
            placeholder={t("choose")}
            options={options.map((option) => ({ value: option.id, label: option.name }))}
            onChange={(event) => setTarget(event.target.value)}
          />
        </FormField>
      ) : null}
      <p className="text-xs text-muted sm:col-span-2">{t("shareNote")}</p>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" size="sm" loading={pending} disabled={!ready || (named && !name.trim())}>
          {t("share")}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setSharing(null)}>
          {tc("cancel")}
        </Button>
      </div>
    </form>
  );
  const rowClass = "flex flex-wrap items-center gap-2 rounded-md border border-border p-2 text-sm";
  const openShare = (id: string) => {
    setAudience("organization");
    setTarget("");
    setSharing(id);
  };
  const shareTarget = audience === "organization" ? null : target;

  return (
    <div className="space-y-3">
      {!list && !failure ? (
        <p role="status" className="text-sm text-muted">
          {tc("loading")}
        </p>
      ) : null}
      {list && kind !== "reports" ? (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">{t("own")}</h3>
          {list.own.length ? (
            <ul className="space-y-2">
              {list.own.map((row) => (
                <li key={row.id} className={rowClass}>
                  <bdi className="min-w-0 flex-1 font-medium break-words">{row.name}</bdi>
                  {!row.available ? <span className="text-xs text-muted">{t("restricted")}</span> : null}
                  {choices(row)}
                  {list.can_share && row.available ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => openShare(row.id)}
                    >
                      {t("share")}
                    </Button>
                  ) : null}
                  {sharing === row.id
                    ? shareForm(() => send({ op: "share", id: row.id, audience, target: shareTarget }), false)
                    : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t(kind === "dashboard" ? "ownEmptyDashboard" : "ownEmpty")}</p>
          )}
        </section>
      ) : null}
      {list ? (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">{t("shared")}</h3>
          {list.shared.length ? (
            <ul className="space-y-2">
              {list.shared.map((row) => (
                <li key={row.id} className={rowClass}>
                  <span className="min-w-0 flex-1 break-words">
                    {renderShared ? renderShared(row) : <bdi className="font-medium">{row.name}</bdi>}
                    <span className="block text-xs text-muted">
                      {t(row.audience)}
                      {row.audience_name ? <bdi> · {row.audience_name}</bdi> : null}
                      {row.is_standard ? ` · ${t("standard")}` : null}
                      {!row.available ? ` · ${t("restricted")}` : null}
                    </span>
                  </span>
                  {choices(row)}
                  {list.can_share && kind !== "reports" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => send({ op: row.is_standard ? "clear_standard" : "set_standard", id: row.id })}
                    >
                      {t(row.is_standard ? "clearStandard" : "makeStandard")}
                    </Button>
                  ) : null}
                  {list.can_share ? (
                    <ConfirmDialog
                      title={t("stopTitle")}
                      body={t("stopBody", { name: row.name })}
                      confirmLabel={t("stop")}
                      cancelLabel={tc("cancel")}
                      trigger={
                        <Button type="button" size="sm" variant="ghost" disabled={pending}>
                          {t("stop")}
                        </Button>
                      }
                      onConfirm={() => send({ op: "unshare", id: row.id })}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t("sharedEmpty")}</p>
          )}
          {list.can_share && report ? (
            sharing === "report" ? (
              shareForm(() => send({ op: "shareReport", name, settings: report, audience, target: shareTarget }), true)
            ) : (
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => openShare("report")}>
                {t("shareReport")}
              </Button>
            )
          ) : null}
        </section>
      ) : null}
      {failure ? (
        <p role="alert" className="text-sm text-danger">
          {t(`failure.${failure}`)}
        </p>
      ) : null}
      {done ? (
        <p role="status" className="text-sm">
          {tc("saved")}
        </p>
      ) : null}
    </div>
  );
}
