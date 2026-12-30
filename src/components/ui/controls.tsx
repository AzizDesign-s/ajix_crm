"use client";

import { Check, ChevronDown, Minus } from "lucide-react";
import { Checkbox as RCheckbox, Popover, RadioGroup as RRadioGroup, Switch as RSwitch } from "radix-ui";
import { useId, type ComponentProps, type ReactNode, type Ref } from "react";
import { cn } from "@/lib/utils";
import { fieldClass } from "./field-class";

export function Checkbox({
  className,
  label,
  description,
  ...props
}: ComponentProps<typeof RCheckbox.Root> & { label?: ReactNode; description?: ReactNode }) {
  const id = useId();
  const box = (
    <RCheckbox.Root
      id={props.id ?? id}
      className={cn(
        "peer relative flex size-5 shrink-0 items-center justify-center rounded border border-field bg-surface transition-colors hover:border-field-hover disabled:opacity-50 data-[state=checked]:border-action data-[state=checked]:bg-action data-[state=indeterminate]:border-action data-[state=indeterminate]:bg-action md:size-4",
        // Alone in a list row there is no label to tap, so the area around the box counts too.
        !label && "before:absolute before:-inset-2 before:content-['']",
        className,
      )}
      {...props}
    >
      <RCheckbox.Indicator className="text-action-foreground">
        {props.checked === "indeterminate" ? (
          <Minus className="size-3" />
        ) : (
          <Check className="size-3" strokeWidth={3} />
        )}
      </RCheckbox.Indicator>
    </RCheckbox.Root>
  );
  if (!label) return box;
  return (
    <div className="flex items-start gap-2.5">
      <div className="pt-0.5">{box}</div>
      <label htmlFor={props.id ?? id} className="text-sm leading-tight">
        <span className="font-medium">{label}</span>
        {description ? <span className="mt-0.5 block text-xs text-muted">{description}</span> : null}
      </label>
    </div>
  );
}

export function Switch({
  className,
  label,
  description,
  ...props
}: ComponentProps<typeof RSwitch.Root> & { label?: ReactNode; description?: ReactNode }) {
  const id = useId();
  const control = (
    <RSwitch.Root
      id={props.id ?? id}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-border-strong transition-colors disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-success",
        className,
      )}
      {...props}
    >
      <RSwitch.Thumb className="pointer-events-none block size-4 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-4 rtl:-translate-x-0.5 rtl:data-[state=checked]:-translate-x-4" />
    </RSwitch.Root>
  );
  if (!label) return control;
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={props.id ?? id} className="text-sm">
        <span className="font-medium">{label}</span>
        {description ? <span className="mt-0.5 block text-xs text-muted">{description}</span> : null}
      </label>
      {control}
    </div>
  );
}

export function RadioGroup({
  options,
  className,
  ...props
}: ComponentProps<typeof RRadioGroup.Root> & {
  options: { value: string; label: ReactNode; description?: ReactNode }[];
}) {
  return (
    <RRadioGroup.Root className={cn("grid gap-2", className)} {...props}>
      {options.map((o) => (
        <label
          key={o.value}
          className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm transition-colors has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary-soft/50"
        >
          <RRadioGroup.Item
            value={o.value}
            className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-field bg-surface data-[state=checked]:border-primary"
          >
            <RRadioGroup.Indicator className="size-2 rounded-full bg-primary" />
          </RRadioGroup.Item>
          <span>
            <span className="font-medium">{o.label}</span>
            {o.description ? <span className="mt-0.5 block text-xs text-muted">{o.description}</span> : null}
          </span>
        </label>
      ))}
    </RRadioGroup.Root>
  );
}

/** Multi-select built on Popover + checkboxes; submits values as repeated hidden inputs. */
export function MultiSelect({
  name,
  options,
  value,
  onChange,
  placeholder,
  label,
  disabled = false,
  id,
  triggerRef,
  onBlur,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: {
  name?: string;
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder: string;
  label: string;
  disabled?: boolean;
  id?: string;
  triggerRef?: Ref<HTMLButtonElement>;
  onBlur?: () => void;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const selected = options.filter((o) => value.includes(o.value));
  return (
    <Popover.Root
      onOpenChange={(open) => {
        if (!open) onBlur?.();
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className={cn(fieldClass, "flex h-auto min-h-10 items-center justify-between gap-2 py-1.5 text-start")}
          aria-label={label}
          id={id}
          ref={triggerRef}
          data-invalid={ariaInvalid ? true : undefined}
          aria-describedby={ariaDescribedBy}
          disabled={disabled}
        >
          <span className="flex flex-wrap gap-1">
            {selected.length === 0 ? <span className="text-subtle">{placeholder}</span> : null}
            {selected.map((s) => (
              <span
                key={s.value}
                className="rounded bg-primary-soft px-1.5 py-0.5 text-xs text-primary-soft-foreground"
              >
                {s.label}
              </span>
            ))}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="floating-pop z-50 max-h-72 w-[var(--radix-popover-trigger-width)] min-w-48 overflow-auto rounded-xl border border-border bg-surface-elevated p-1 shadow-lg"
        >
          {options.map((o) => {
            const checked = value.includes(o.value);
            return (
              <label
                key={o.value}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-muted"
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={(c) => onChange(c ? [...value, o.value] : value.filter((v) => v !== o.value))}
                  aria-label={o.label}
                  disabled={disabled}
                />
                {o.label}
              </label>
            );
          })}
        </Popover.Content>
      </Popover.Portal>
      {name ? value.map((v) => <input key={v} type="hidden" name={name} value={v} />) : null}
    </Popover.Root>
  );
}
