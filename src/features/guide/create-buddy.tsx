"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Falcon } from "@/components/motion/falcon";
import { cn } from "@/lib/utils";

type Field = { id: string; label: string; done: boolean };
type Reading = { invalid: boolean; name: string; fields: Field[] };
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const REQUIRED = ["input", "select", "textarea"].map((tag) => tag + "[required]").join(",");

function read(frame: Element): Reading {
  const controls = [...frame.querySelectorAll<Control>(REQUIRED)].filter((control) => control.id && !control.disabled);
  const fields = controls.map((control) => ({
    id: control.id,
    label: (control.labels?.[0]?.firstChild?.textContent ?? control.getAttribute("aria-label") ?? "").trim(),
    done:
      control instanceof HTMLInputElement && control.type === "checkbox"
        ? control.checked
        : control.value.trim() !== "" && control.getAttribute("aria-invalid") !== "true",
  }));
  const first = frame.querySelector<HTMLInputElement>(
    "input:is([type='text'], :not([type])):not([readonly], [disabled], [role='combobox'])",
  );
  return {
    invalid: Boolean(frame.querySelector("[aria-invalid='true']")),
    name: first?.value.trim() ?? "",
    fields: fields.filter((field) => field.label),
  };
}

/**
 * The other half of a create page: AJIX midnight with the mark as a watermark. It follows the form as it is
 * filled in and shows what is still needed; each item takes you to its field.
 */
export function CreateBuddy({ title, compact }: { title: string; compact?: boolean }) {
  const t = useTranslations("createBuddy");
  const root = useRef<HTMLDivElement>(null);
  const [reading, setReading] = useState<Reading>({ invalid: false, name: "", fields: [] });
  useEffect(() => {
    const frame = root.current?.closest("[data-create-frame]");
    if (!frame) return;
    let queued = 0;
    const update = () => {
      cancelAnimationFrame(queued);
      queued = requestAnimationFrame(() => {
        const next = read(frame);
        setReading((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
      });
    };
    const observer = new MutationObserver((changes) => {
      if (changes.some((change) => !root.current?.contains(change.target))) update();
    });
    observer.observe(frame, { subtree: true, childList: true, attributeFilter: ["aria-invalid", "required"] });
    frame.addEventListener("input", update);
    frame.addEventListener("change", update);
    update();
    return () => {
      cancelAnimationFrame(queued);
      observer.disconnect();
      frame.removeEventListener("input", update);
      frame.removeEventListener("change", update);
    };
  }, []);
  const { name, fields, invalid } = reading;
  const done = fields.filter((field) => field.done).length;
  const complete = fields.length > 0 && done === fields.length && !invalid;
  return (
    <div ref={root} data-create-buddy="" data-compact={compact ? "" : undefined} className="create-buddy hero dark">
      <div className={cn("flex items-center gap-4", !compact && "lg:block")}>
        <Falcon mood={complete ? "done" : "greet"} className={cn("size-16", !compact && "lg:size-32")} />
        <div className={cn("min-w-0 flex-1", !compact && "lg:mt-4")}>
          <p className="text-13 text-muted">{title}</p>
          <p
            className={cn(
              "text-xl leading-7 font-semibold [overflow-wrap:anywhere]",
              !compact && "lg:text-2xl lg:leading-8",
            )}
            dir="auto"
          >
            {name || t("start")}
          </p>
          <p className="mt-1 text-sm text-muted" aria-live="polite">
            {invalid
              ? t("fix")
              : fields.length === 0
                ? t("noRequired")
                : complete
                  ? t("ready")
                  : t("progress", { done, total: fields.length })}
          </p>
        </div>
      </div>
      {fields.length ? (
        <>
          <div aria-hidden className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-(image:--action-gradient) transition-[width] duration-300"
              style={{ width: (done / fields.length) * 100 + "%" }}
            />
          </div>
          <ul aria-label={t("needed")} className={cn("mt-4 hidden gap-1", !compact && "lg:grid")}>
            {fields.map((field) => (
              <li key={field.id}>
                <button
                  type="button"
                  className="flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 text-start text-sm hover:bg-white/10"
                  onClick={() => document.getElementById(field.id)?.focus()}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-5 shrink-0 place-items-center rounded-full border",
                      field.done ? "border-transparent bg-action text-action-foreground" : "border-white/45",
                    )}
                  >
                    {field.done ? <Check className="size-3" /> : null}
                  </span>
                  <span className={cn(field.done && "text-muted")}>{field.label}</span>
                  <span className="sr-only">{t(field.done ? "filled" : "missing")}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
