"use client";

import { useLocale } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { setSupportResponseTarget } from "./actions";
import { parseResponseTarget, responsePolicyCopy } from "./response-policy";

export function SupportResponsePolicyForm({ minutes }: { minutes: number | null }) {
  const copy = responsePolicyCopy(useLocale());
  const [input, setInput] = useState(minutes === null ? "" : String(minutes));
  const [error, setError] = useState("");
  const { run, pending } = useAction();
  return (
    <details className="mb-3 rounded-xl border border-border bg-surface p-4">
      <summary className="cursor-pointer text-sm font-semibold">{copy.title}</summary>
      <form
        className="mt-3 flex max-w-lg flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          const parsed = parseResponseTarget(input);
          if (parsed === undefined) {
            setError(copy.invalid);
            return;
          }
          setError("");
          void run(() => setSupportResponseTarget(input), { successMessage: copy.saved });
        }}
      >
        <FormField label={copy.minutes} hint={copy.hint} error={error}>
          <Input
            value={input}
            inputMode="numeric"
            onChange={(e) => {
              setInput(e.target.value);
              setError("");
            }}
          />
        </FormField>
        <Button type="submit" loading={pending}>
          {copy.save}
        </Button>
      </form>
    </details>
  );
}
