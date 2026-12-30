"use client";

import { Check, ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import { useTranslations } from "next-intl";
import { useId, useState, type KeyboardEvent, type Ref } from "react";
import { cn } from "@/lib/utils";
import { fieldClass } from "./field-class";
import { Input } from "./input";
import type { Option } from "./select";

/** Lists shorter than this stay native selects, which work better on phones and with assistive technology. */
export const SEARCHABLE_FROM = 12;
const SHOWN = 100;
const normalize = (text: string) => text.normalize("NFKC").toLocaleLowerCase();
export function matchingOptions(options: readonly Option[], query: string) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return options.filter((option) => words.every((word) => normalize(option.label).includes(word)));
}

export function SearchableSelect({
  options,
  value,
  onChange,
  onBlur,
  label,
  placeholder = "—",
  clearable = true,
  disabled,
  triggerRef,
  id,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-describedby": describedBy,
}: {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  label: string;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  triggerRef?: Ref<HTMLButtonElement>;
  id?: string;
  /** Only where no visible field label names the button. */
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const t = useTranslations("common");
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const matches = matchingOptions(options, query);
  const shown = [
    ...(clearable && !query.trim() ? [{ value: "", label: placeholder }] : []),
    ...matches.slice(0, SHOWN),
  ] as Option[];
  const selected = options.find((option) => option.value === value);
  const change = (next: boolean) => {
    setOpen(next);
    setQuery("");
    setActive(0);
    if (!next) onBlur?.();
  };
  const choose = (option: Option | undefined) => {
    if (!option || option.disabled) return;
    onChange(option.value);
    change(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = Math.min(Math.max(active + step, 0), Math.max(shown.length - 1, 0));
      setActive(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      // Choosing a value must not submit the surrounding form.
      event.preventDefault();
      choose(shown[active]);
    }
  };
  return (
    <Popover.Root open={open} onOpenChange={change}>
      <Popover.Trigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          id={id}
          ref={triggerRef}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid}
          aria-describedby={describedBy}
          className={cn(fieldClass, "flex h-9 items-center justify-between gap-2 text-start")}
        >
          <span className={cn("truncate", !selected && "text-subtle")}>{selected?.label ?? placeholder}</span>
          <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          aria-label={label}
          className="floating-pop z-50 w-[var(--radix-popover-trigger-width)] min-w-56 rounded-xl border border-border bg-surface-elevated p-2 shadow-lg"
        >
          <Input
            type="search"
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={shown.length ? `${listId}-${active}` : undefined}
            aria-label={`${t("search")}: ${label}`}
            placeholder={t("search")}
            maxLength={80}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          <ul id={listId} role="listbox" aria-label={label} className="mt-2 max-h-60 overflow-auto">
            {shown.map((option, index) => (
              <li
                key={option.value || "none"}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={option.value === value}
                aria-disabled={option.disabled}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm",
                  index === active && "bg-surface-muted",
                  option.disabled && "cursor-not-allowed opacity-50",
                )}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(option)}
              >
                <span className="min-w-0 truncate">{option.label}</span>
                {option.value === value ? <Check className="size-4 shrink-0 text-primary" aria-hidden /> : null}
              </li>
            ))}
          </ul>
          {!matches.length || matches.length > SHOWN ? (
            <p role="status" className="px-2 py-1.5 text-xs text-muted">
              {matches.length ? t("searchMore", { count: SHOWN }) : t("noResults")}
            </p>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
