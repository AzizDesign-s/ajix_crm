"use client";

import { Eye, EyeOff, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const fieldClass =
  "block w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-foreground shadow-xs transition-colors placeholder:text-subtle hover:border-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger/20";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(fieldClass, "h-9", className)} {...props} />;
}

export function Textarea({ className, rows = 4, ...props }: ComponentProps<"textarea">) {
  return <textarea rows={rows} className={cn(fieldClass, "min-h-20 py-2 leading-relaxed", className)} {...props} />;
}

export function PasswordInput({
  className,
  showLabel,
  hideLabel,
  ...props
}: ComponentProps<"input"> & { showLabel?: string; hideLabel?: string }) {
  const t = useTranslations("common");
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input type={visible ? "text" : "password"} className={cn("pe-10", className)} {...props} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 end-0 flex w-10 items-center justify-center text-muted hover:text-foreground"
        aria-label={visible ? (hideLabel ?? t("hidePassword")) : (showLabel ?? t("showPassword"))}
        aria-pressed={visible}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function SearchInput({ className, onClear, ...props }: ComponentProps<"input"> & { onClear?: () => void }) {
  const t = useTranslations("common");
  return (
    <div className={cn("relative", className)}>
      <Search
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-subtle"
        aria-hidden
      />
      <Input type="search" className="ps-9 pe-8 [&::-webkit-search-cancel-button]:hidden" {...props} />
      {onClear && props.value ? (
        <button
          type="button"
          onClick={onClear}
          className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-foreground"
          aria-label={t("clearSearch")}
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

export function CurrencyInput({
  currency = "AED",
  className,
  ...props
}: ComponentProps<"input"> & { currency?: string }) {
  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-xs font-medium text-muted">
        {currency}
      </span>
      <Input type="number" inputMode="decimal" step="0.01" min="0" className="tabular ps-12" {...props} />
    </div>
  );
}

export function PhoneInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <Input
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      placeholder="+971 50 123 4567"
      pattern="^[+0-9 ()\-]{7,20}$"
      dir="ltr"
      className={cn("text-start", className)}
      {...props}
    />
  );
}

export function DateInput({ className, ...props }: ComponentProps<"input">) {
  return <Input type="date" className={cn("tabular", className)} {...props} />;
}

export function DateTimeInput({ className, ...props }: ComponentProps<"input">) {
  return <Input type="datetime-local" className={cn("tabular", className)} {...props} />;
}

export function DateRangePicker({
  from,
  to,
  fromName = "from",
  toName = "to",
  fromLabel,
  toLabel,
}: {
  from?: string;
  to?: string;
  fromName?: string;
  toName?: string;
  fromLabel: string;
  toLabel: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <DateInput name={fromName} defaultValue={from} aria-label={fromLabel} className="w-36" />
      <span className="text-muted" aria-hidden>
        –
      </span>
      <DateInput name={toName} defaultValue={to} aria-label={toLabel} className="w-36" />
    </div>
  );
}
