"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import s from "./preference-toggle.module.css";

type ToggleOption<T extends string> = {
  value: T;
  label: string;
  content: ReactNode;
};

/** A compact button for choosing between two named preferences, not an on/off setting. */
export function PreferenceToggle<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: readonly [ToggleOption<T>, ToggleOption<T>];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const atEnd = value === options[1].value;
  const current = options[atEnd ? 1 : 0];
  const next = options[atEnd ? 0 : 1];

  return (
    <button
      type="button"
      className={s.toggle}
      data-position={atEnd ? "end" : "start"}
      title={next.label}
      disabled={disabled}
      onClick={() => onChange(next.value)}
    >
      <span className="sr-only">{`${label}: ${current.label}`}</span>
      <span className={s.track} aria-hidden="true">
        <span className={s.state}>{current.content}</span>
        <span className={s.thumb}>
          <Image
            src={atEnd ? "/ajix-toggle-bright.svg" : "/ajix-toggle-dark.svg"}
            alt=""
            width={43}
            height={26}
            unoptimized
          />
        </span>
      </span>
    </button>
  );
}
