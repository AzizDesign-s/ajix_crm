import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("ajix-mark inline-grid size-10 shrink-0 place-items-center rounded-xl", className)} aria-hidden>
      <svg viewBox="0 0 40 40" fill="none" className="size-[62%]">
        <path d="M6 31 19 8h5l-6 10h7l8 13h-6l-5-8h-7l-4 8H6Z" fill="currentColor" />
        <path d="M27 8h7l-4 7h-7l4-7Z" fill="var(--brand-highlight)" />
      </svg>
    </span>
  );
}
