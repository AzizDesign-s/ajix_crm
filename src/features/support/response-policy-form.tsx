"use client";

import { useLocale } from "next-intl";
import { useState } from "react";
import { Alert } from "@/components/ui/feedback";
import { Sheet } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { setSupportResponseTarget } from "./actions";
import { parseResponseTarget, responsePolicyCopy } from "./response-policy";

export function SupportResponsePolicyForm({
  minutes,
  unavailable = false,
}: {
  minutes: number | null;
  unavailable?: boolean;
}) {
  const copy = responsePolicyCopy(useLocale());
  const [input, setInput] = useState(minutes === null ? "" : String(minutes));
  const [error, setError] = useState("");
  const { run, pending } = useAction();
  return (
    <Sheet
      title={copy.title}
      description={copy.hint}
      trigger={
        <Button variant="outline" size="sm" className="min-h-11 max-w-full text-start whitespace-normal">
          {copy.title}
        </Button>
      }
    >
      {unavailable ? (
        <Alert tone="warning">{copy.unavailable}</Alert>
      ) : (
        <form
          className="grid max-w-sm gap-3"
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
      )}
    </Sheet>
  );
}
