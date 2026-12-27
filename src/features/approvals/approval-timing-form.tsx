"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { saveApprovalTiming } from "./approval-timing-action";
import type { ApprovalTiming } from "./approval-timing-model";

export function ApprovalTimingForm({ org, initial }: { org: string; initial: ApprovalTiming }) {
  const t = useTranslations("approvalTiming");
  const tc = useTranslations("common");
  const [remind, setRemind] = useState(String(initial.remind_hours));
  const [deadline, setDeadline] = useState(initial.deadline_hours ? String(initial.deadline_hours) : "");
  const { run, pending } = useAction();
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() =>
              saveApprovalTiming({
                org,
                remind_hours: Number(remind),
                deadline_hours: deadline ? Number(deadline) : null,
              }),
            );
          }}
        >
          <FormField label={t("remind")} required>
            <Input
              type="number"
              min={1}
              max={720}
              value={remind}
              onChange={(event) => setRemind(event.target.value)}
              required
            />
          </FormField>
          <FormField label={t("deadline")}>
            <Input
              type="number"
              min={1}
              max={2160}
              value={deadline}
              onChange={(event) => setDeadline(event.target.value)}
            />
          </FormField>
          <Button type="submit" size="sm" loading={pending}>
            {tc("save")}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
