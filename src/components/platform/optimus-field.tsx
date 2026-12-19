"use client";

import { Info } from "lucide-react";
import { useLocale } from "next-intl";
import { cloneElement, useId, useState, type ReactElement, type ReactNode } from "react";
import { Tooltip } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";
import styles from "./optimus-create-form.module.css";

type NativeField = {
  id?: string;
  required?: boolean;
  "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling";
  "aria-describedby"?: string;
};

function FieldHelp({
  label,
  help,
  id,
  expanded,
  setExpanded,
}: {
  label: string;
  help: string;
  id: string;
  expanded: boolean;
  setExpanded: (value: boolean) => void;
}) {
  const locale = useLocale();
  return (
    <Tooltip content={help}>
      <button
        type="button"
        className={styles.help}
        aria-label={(locale === "ar" ? "مساعدة: " : "Help: ") + label}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(!expanded)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setExpanded(false);
        }}
      >
        <Info size={13} aria-hidden />
      </button>
    </Tooltip>
  );
}

export function OptimusField({
  label,
  help,
  required,
  hint,
  error,
  optionalLabel,
  className,
  children,
  htmlFor,
}: {
  label: string;
  help: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  optionalLabel?: string;
  className?: string;
  children: ReactElement;
  htmlFor?: string;
}) {
  const fallback = useId();
  const [expanded, setExpanded] = useState(false);
  const field = children as ReactElement<NativeField>;
  const id = field.props.id ?? htmlFor ?? fallback;
  const helpId = id + "-field-help";
  const hintId = id + "-field-hint";
  const errorId = id + "-field-error";
  const describedBy = [field.props["aria-describedby"], helpId, hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(" ");
  const control = cloneElement(field, {
    id,
    required: required || field.props.required,
    "aria-invalid": error ? true : field.props["aria-invalid"],
    "aria-describedby": describedBy,
  });
  return (
    <div className={cn(styles.field, className)}>
      <div className={styles.fieldTop}>
        <label htmlFor={id}>
          {label}
          {required ? (
            <span className="ms-1 text-subtle" aria-hidden>
              *
            </span>
          ) : optionalLabel ? (
            <span className={styles.optional}>({optionalLabel})</span>
          ) : null}
        </label>
        <FieldHelp label={label} help={help} id={helpId} expanded={expanded} setExpanded={setExpanded} />
      </div>
      <div className={styles.fieldBody}>{control}</div>
      <p id={helpId} className={expanded ? styles.fieldNote : "sr-only"}>
        {help}
      </p>
      {hint ? (
        <div id={hintId} className={styles.fieldNote}>
          {hint}
        </div>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className={styles.fieldError}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function OptimusFieldsetHelp({ label, help }: { label: string; help: string }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <FieldHelp label={label} help={help} id={id} expanded={expanded} setExpanded={setExpanded} />
      <span id={id} className={expanded ? styles.fieldNote : "sr-only"}>
        {help}
      </span>
    </>
  );
}
