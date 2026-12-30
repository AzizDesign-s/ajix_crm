import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { fieldClass } from "./field-class";

export type Option = { value: string; label: string; disabled?: boolean };

/** Compact select for toolbars. The first option carries the label, so an unused filter reads as its own name. */
export function FilterSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <span className={cn("relative inline-flex max-w-44 min-w-0", className)}>
      <select
        className="h-9 w-full min-w-0 appearance-none truncate rounded-md border border-control bg-surface ps-3 pe-8 text-base text-foreground transition-colors duration-150 hover:border-border-strong focus:border-ring focus:ring-3 focus:ring-ring/20 focus:outline-none disabled:cursor-not-allowed disabled:text-muted data-[active=true]:border-action data-[active=true]:bg-primary-soft data-[active=true]:font-medium md:text-13"
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-muted"
        aria-hidden
      />
    </span>
  );
}

/** Accessible native select — reliable keyboard, screen-reader and mobile behaviour. */
export function Select({
  options,
  placeholder,
  className,
  ...props
}: ComponentProps<"select"> & { options: Option[]; placeholder?: string }) {
  return (
    <div className={cn("relative", className)}>
      <select className={cn(fieldClass, "h-10 appearance-none truncate pe-9")} {...props}>
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        aria-hidden
      />
    </div>
  );
}
