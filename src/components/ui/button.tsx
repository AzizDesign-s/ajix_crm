import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Spinner } from "./spinner";

/**
 * One filled action per view (primary); everything beside it is outline or ghost.
 * gradient-1 (royal) and gradient-2 (ember) mark a feature or a celebration, never a second primary.
 */
const variants = {
  primary:
    "border border-transparent bg-action bg-(image:--action-gradient) text-action-foreground shadow-xs hover:bg-action-hover hover:bg-(image:--action-gradient-hover) hover:shadow-md aria-disabled:opacity-50",
  secondary: "border border-transparent bg-surface-muted text-foreground hover:bg-surface-sunken",
  outline:
    "border border-control bg-surface text-foreground shadow-xs hover:border-border-strong hover:bg-surface-muted data-[state=open]:bg-surface-muted",
  ghost:
    "border border-transparent text-muted hover:bg-surface-muted hover:text-foreground data-[state=open]:bg-surface-muted data-[state=open]:text-foreground",
  "gradient-1":
    "border border-transparent bg-(image:--gradient-1) text-white shadow-xs hover:shadow-md hover:brightness-110",
  "gradient-2":
    "border border-transparent bg-(image:--gradient-2) text-white shadow-xs hover:shadow-md hover:brightness-110",
  danger: "border border-transparent bg-danger-fill text-white shadow-xs hover:brightness-110",
  "danger-outline": "border border-danger/45 bg-surface text-danger hover:bg-danger-soft",
  link: "h-auto px-0 text-primary underline-offset-4 hover:underline",
} as const;

const sizes = {
  xs: "h-7 gap-1 rounded-sm px-2 text-xs",
  sm: "h-9 gap-1.5 rounded-md px-3 text-13",
  md: "h-10 gap-2 rounded-md px-4 text-sm",
  lg: "h-11 gap-2 rounded-md px-5 text-sm",
  icon: "size-10 rounded-md",
  "icon-sm": "size-9 rounded-md",
} as const;

export type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
  asChild?: boolean;
};

export function buttonClass(
  variant: keyof typeof variants = "primary",
  size: keyof typeof sizes = "md",
  className?: string,
) {
  return cn(
    "inline-flex shrink-0 cursor-pointer items-center justify-center font-semibold whitespace-nowrap transition-[background-color,border-color,color,filter,box-shadow,transform] duration-150 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:not-disabled:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
    "crm-button",
    sizes[size],
    variants[variant],
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  asChild = false,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  if (asChild) {
    return (
      <Slot.Root className={buttonClass(variant, size, className)} {...props}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner className="size-4" /> : null}
      {children}
    </button>
  );
}

export function IconButton({ label, ...props }: ButtonProps & { label: string }) {
  return <Button size="icon" variant="ghost" aria-label={label} title={label} {...props} />;
}
