import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Keeps an occasional control one press away, so it does not push the everyday content down the page.
 * Native details: works before scripts load, by keyboard, and find-in-page can open it.
 */
export function Disclosure({
  label,
  defaultOpen,
  className,
  children,
}: {
  label: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <details open={defaultOpen} className={cn("group/disclosure min-w-0", className)}>
      <summary className="inline-flex min-h-9 max-w-full cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm font-medium text-primary hover:bg-surface-muted [&::-webkit-details-marker]:hidden">
        <ChevronDown
          className="size-4 shrink-0 -rotate-90 transition-transform group-open/disclosure:rotate-0 motion-reduce:transition-none rtl:rotate-90 rtl:group-open/disclosure:rotate-0"
          aria-hidden
        />
        {label}
      </summary>
      <div className="min-w-0 pt-3">{children}</div>
    </details>
  );
}
