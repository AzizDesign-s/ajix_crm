import Image from "next/image";
import { cn, initials } from "@/lib/utils";

const palette = [
  "bg-(--avatar-1)",
  "bg-(--avatar-2)",
  "bg-(--avatar-3)",
  "bg-(--avatar-4)",
  "bg-(--avatar-5)",
  "bg-(--avatar-6)",
  "bg-(--avatar-7)",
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
  const sizes = {
    xs: "size-5 text-[0.5625rem]",
    sm: "size-6 text-[0.625rem]",
    md: "size-8 text-xs",
    lg: "size-11 text-sm",
  };
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white select-none",
        colorFor(name ?? "?"),
        sizes[size],
        className,
      )}
      title={name ?? undefined}
      aria-hidden={!name}
    >
      {src ? (
        <Image src={src} alt="" unoptimized fill className="object-cover" />
      ) : (
        // Drawn, not text: initials stand in for a picture, so they must not join the name of a link around them.
        <span aria-hidden data-initials={initials(name)} className="before:content-[attr(data-initials)]" />
      )}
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
        <span className="inline-flex size-6 items-center justify-center rounded-full bg-surface-muted text-[0.625rem] font-semibold text-muted ring-2 ring-surface">
          +{rest}
        </span>
      ) : null}
    </div>
  );
}
