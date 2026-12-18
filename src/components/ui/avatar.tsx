import Image from "next/image";
import { cn, initials } from "@/lib/utils";

const palette = [
  "bg-blue-700",
  "bg-sky-800",
  "bg-blue-900",
  "bg-slate-700",
  "bg-cyan-800",
  "bg-blue-800",
  "bg-sky-700",
];

function colorFor(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

export function Avatar({
  name,
  src,
  size = "md",
  className,
}: {
  name: string | null | undefined;
  src?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const sizes = { xs: "size-5 text-[9px]", sm: "size-6 text-[10px]", md: "size-8 text-xs", lg: "size-11 text-sm" };
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white ring-2 ring-surface select-none",
        colorFor(name ?? "?"),
        sizes[size],
        className,
      )}
      title={name ?? undefined}
      aria-hidden={!name}
    >
      {src ? <Image src={src} alt="" unoptimized fill className="object-cover" /> : initials(name)}
    </span>
  );
}

export function AvatarGroup({ names, max = 4 }: { names: string[]; max?: number }) {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return (
    <div className="flex -space-x-2 rtl:space-x-reverse" aria-label={names.join(", ")}>
      {shown.map((n, i) => (
        <Avatar key={`${n}-${i}`} name={n} size="sm" />
      ))}
      {rest > 0 ? (
        <span className="inline-flex size-6 items-center justify-center rounded-full bg-surface-muted text-[10px] font-semibold text-muted ring-2 ring-surface">
          +{rest}
        </span>
      ) : null}
    </div>
  );
}
