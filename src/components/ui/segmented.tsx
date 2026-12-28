import type { ComponentProps, ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** A short set of views or ranges where exactly one is active. Two to five options; more belong in a select. */
export function SegmentedGroup({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("inline-flex max-w-full overflow-x-auto rounded-md bg-surface-sunken p-0.5", className)}
    >
      {children}
    </div>
  );
}

/** The same switch when each option has its own address. */
export function SegmentLink({ active, className, ...props }: ComponentProps<typeof Link> & { active: boolean }) {
  return (
    <Link
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-sm px-3 text-13 font-medium whitespace-nowrap transition-colors duration-150 [&_svg]:size-4",
        active ? "bg-surface text-foreground shadow-xs" : "text-muted hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function Segment({ active, className, ...props }: ComponentProps<"button"> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm px-2.5 text-13 font-medium whitespace-nowrap transition-colors duration-150 [&_svg]:size-4",
        active ? "bg-surface text-foreground shadow-xs" : "text-muted hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}
