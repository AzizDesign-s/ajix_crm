"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useState, useSyncExternalStore } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { SavedViewSync } from "./saved-view-sync";

type Preset = { name: string; query: string };
const allowedFields = {
  audit: new Set(["scope", "actor_type", "organization_id", "q", "from", "to", "automatic"]),
  organizations: new Set(["status", "sort", "dir"]),
  billing: new Set(["status", "order", "aging"]),
  subscriptions: new Set(["status", "cycle", "order", "deadline"]),
};
type ListArea = keyof typeof allowedFields;
function readPresets(raw: string, fields: ReadonlySet<string>): Preset[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is Preset =>
          x &&
          typeof x.name === "string" &&
          x.name.length > 0 &&
          x.name.length <= 40 &&
          typeof x.query === "string" &&
          x.query.startsWith("?") &&
          x.query.length <= 1200 &&
          [...new URLSearchParams(x.query).keys()].every((key) => fields.has(key)),
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}
const changeEvent = "ajix.audit.filters.updated";
const subscribe = (listener: () => void) => {
  window.addEventListener(changeEvent, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener("storage", listener);
  };
};
export function PlatformSavedViews({
  query,
  scopeKey,
  locale,
  area,
}: {
  query: string;
  scopeKey: string;
  locale: string;
  area: ListArea;
}) {
  const key = "ajix." + area + ".presets." + scopeKey;
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key) ?? "[]";
      } catch {
        return "[]";
      }
    },
    () => "[]",
  );
  const saved = readPresets(raw, allowedFields[area]);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const ar = locale === "ar";
  const copy = ar
    ? {
        title: "المرشحات المحفوظة في هذا المتصفح",
        name: "اسم المرشح",
        save: "حفظ",
        remove: "حذف",
        done: "تم التحديث.",
        failed: "تعذر الحفظ في هذا المتصفح.",
      }
    : {
        title: "This browser",
        name: "Filter name",
        save: "Save filter",
        remove: "Remove",
        done: "Saved filters updated.",
        failed: "This browser could not save the filter.",
      };
  const setSaved = (presets: Preset[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(presets));
      window.dispatchEvent(new Event(changeEvent));
      setNotice(copy.done);
      return true;
    } catch {
      setNotice(copy.failed);
      return false;
    }
  };
  const save = () => {
    const label = name.trim();
    if (!label || !query) return;
    if (
      setSaved(
        [{ name: label, query }, ...saved.filter((item) => item.name !== label && item.query !== query)].slice(0, 5),
      )
    )
      setName("");
  };
  return (
    <section className="space-y-2" aria-label={copy.title}>
      <p className="text-sm font-medium">{copy.title}</p>
      <ul className="flex flex-wrap gap-2">
        {saved.map((item) => (
          <li key={item.name} className="flex items-center gap-1">
            <Dialog.Close asChild>
              <Link href={"/admin/" + area + item.query} className={buttonClass("outline", "sm")}>
                {item.name}
              </Link>
            </Dialog.Close>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSaved(saved.filter((p) => p.name !== item.name))}
              aria-label={copy.remove + " " + item.name}
            >
              {copy.remove}
            </Button>
          </li>
        ))}
      </ul>
      {query ? (
        <div className="flex max-w-sm items-center gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label={copy.name}
            placeholder={copy.name}
            maxLength={40}
          />
          <Button size="sm" variant="outline" disabled={!name.trim()} onClick={save}>
            {copy.save}
          </Button>
        </div>
      ) : null}
      <p role="status" className="text-xs text-muted">
        {notice}
      </p>
      <SavedViewSync key={key} area={area} query={query} locale={locale} />
    </section>
  );
}
