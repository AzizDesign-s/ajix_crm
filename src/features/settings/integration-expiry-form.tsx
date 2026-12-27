"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { saveIntegrationExpiry } from "./integration-expiry-action";

export function IntegrationExpiryForm({
  org,
  connection,
  expires,
}: {
  org: string;
  connection: string;
  expires: string | null;
}) {
  const t = useTranslations("integrationDirectory");
  const tc = useTranslations("common");
  const [value, setValue] = useState(expires ?? "");
  const { run, pending } = useAction();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => saveIntegrationExpiry({ org, connection, expires: value || null }));
      }}
    >
      <FormField label={t("expiresOn")}>
        <Input type="date" value={value} onChange={(event) => setValue(event.target.value)} />
      </FormField>
      <Button type="submit" size="sm" variant="outline" loading={pending}>
        {tc("save")}
      </Button>
    </form>
  );
}
