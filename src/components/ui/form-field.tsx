import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type FieldChildProps = { id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string; required?: boolean };

/** Label + control + hint + error with correct ARIA wiring. */
export function FormField({
  label,
  hint,
  error,
  required,
  optionalLabel,
  className,
  children,
  htmlFor,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  optionalLabel?: string;
  className?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  const generated = useId();
  const field = isValidElement(children) ? (children as ReactElement<FieldChildProps>) : null;
  const id = field?.props.id ?? htmlFor ?? generated;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  const control = field
    ? cloneElement(field, {
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
        required: required || field.props.required,
      })
    : children;

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="flex items-center gap-1 text-sm font-medium text-foreground">
        {label}
        {required ? (
          <span className="text-danger" aria-hidden>
            *
          </span>
        ) : optionalLabel ? (
          <span className="text-xs font-normal text-subtle">({optionalLabel})</span>
        ) : null}
      </label>
      {control}
      {hint && !error ? (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
