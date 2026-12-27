"use client";

import { useFormatLocale } from "@/components/format-locale";
import { AtSign, History } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { formatDateTime } from "@/lib/utils";
import { loadMentionPeople, loadTextVersions } from "./collaboration-actions";
import type { CollaborationItem, CollaborationTarget, MentionPerson, TextVersion } from "./collaboration-model";

/** Chooses colleagues to notify. Only people who can already open the record are offered. */
export function MentionPicker({
  target,
  value,
  onChange,
  disabled,
}: {
  target: CollaborationTarget;
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("collaboration");
  const [people, setPeople] = useState<MentionPerson[] | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [loading, start] = useTransition();
  function toggle() {
    setOpen(!open);
    if (open || people) return;
    start(async () => {
      const result = await loadMentionPeople(target).catch(() => null);
      setError(!result?.ok);
      if (result?.ok) setPeople(result.data);
    });
  }
  return (
    <div className="space-y-2">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-expanded={open}
        disabled={disabled}
        loading={loading}
        onClick={toggle}
      >
        <AtSign aria-hidden />
        {value.length ? t("mentionCount", { count: value.length }) : t("mention")}
      </Button>
      {open && error ? (
        <p role="alert" className="text-xs text-danger">
          {t("peopleFailed")}
        </p>
      ) : null}
      {open && people ? (
        people.length ? (
          <fieldset
            className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-border p-2"
            disabled={disabled}
          >
            <legend className="px-1 text-xs text-muted">{t("mentionHint")}</legend>
            {people.map((person) => (
              <label key={person.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={value.includes(person.id)}
                  disabled={!value.includes(person.id) && value.length >= 10}
                  onChange={(event) =>
                    onChange(event.target.checked ? [...value, person.id] : value.filter((id) => id !== person.id))
                  }
                />
                <bdi>{person.name}</bdi>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="text-xs text-muted">{t("noPeople")}</p>
        )
      ) : null}
    </div>
  );
}

/** Who was mentioned, and earlier wording for text that was edited. */
export function CollaborationFacts({
  target,
  item,
  timezone,
}: {
  target: CollaborationTarget;
  item: CollaborationItem | undefined;
  timezone: string;
}) {
  const t = useTranslations("collaboration");
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<TextVersion[] | null>(null);
  const [error, setError] = useState(false);
  if (!item || (!item.mentions.length && !item.versions)) return null;
  async function show(next: boolean) {
    setOpen(next);
    if (!next || !item) return;
    setVersions(null);
    setError(false);
    const result = await loadTextVersions({ ...target, source: item.id }).catch(() => null);
    if (result?.ok) setVersions(result.data);
    else setError(true);
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
      {item.mentions.length ? (
        <span className="flex items-center gap-1">
          <AtSign className="size-3" aria-hidden />
          {t("mentioned", { names: item.mentions.join(locale === "ar" ? "، " : ", ") })}
        </span>
      ) : null}
      {item.versions ? (
        <Modal
          open={open}
          onOpenChange={(next) => void show(next)}
          title={t("historyTitle")}
          description={t("historyHint")}
          trigger={
            <Button type="button" size="sm" variant="ghost">
              <History aria-hidden />
              {t("history", { count: item.versions })}
            </Button>
          }
        >
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {t("failed")}
            </p>
          ) : !versions ? (
            <p role="status" className="text-sm text-muted">
              {t("loading")}
            </p>
          ) : (
            <ol className="divide-y divide-border">
              {versions.map((version) => (
                <li key={version.replaced_at} className="space-y-1 py-3">
                  <p className="text-xs text-muted">
                    {t("replaced", { date: formatDateTime(version.replaced_at, formatLocale, timezone) })}
                  </p>
                  <p className="text-sm break-words whitespace-pre-wrap" dir="auto">
                    {version.body}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Modal>
      ) : null}
    </div>
  );
}
