"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { transferWorkspaceOwner } from "./workspace-owner-transfer-action";

export type OwnerTransferOption = { id: string; name: string };

export function WorkspaceOwnerTransfer({
  options,
  unavailable,
  mfaRequired,
}: {
  options: OwnerTransferOption[];
  unavailable: boolean;
  mfaRequired: boolean;
}) {
  const t = useTranslations("ownerTransfer");
  const [selected, setSelected] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const { run, pending } = useAction();
  const eligible = options.some((candidate) => candidate.id === selected);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-4">
        {mfaRequired ? (
          <Alert tone="warning">{t("mfaRequired")}</Alert>
        ) : unavailable ? (
          <Alert tone="warning">{t("unavailable")}</Alert>
        ) : options.length === 0 ? (
          <Alert>{t("noCandidates")}</Alert>
        ) : (
          <>
            <FormField label={t("target")} required>
              <Select
                options={options.map((candidate) => ({
                  value: candidate.id,
                  label: candidate.name || t("unnamed", { id: candidate.id.slice(0, 8) }),
                }))}
                placeholder={t("choose")}
                value={selected}
                disabled={pending}
                onChange={(e) => {
                  setSelected(e.target.value);
                  setConfirmed(false);
                }}
              />
            </FormField>
            <Checkbox
              label={t("confirm")}
              checked={confirmed}
              disabled={!eligible || pending}
              onCheckedChange={(value) => setConfirmed(value === true)}
            />
            <Button
              variant="danger-outline"
              loading={pending}
              disabled={!eligible || !confirmed}
              onClick={() =>
                void run(() => transferWorkspaceOwner({ membershipId: selected, confirmed }), {
                  onSuccess: () => {
                    setConfirmed(false);
                    setSelected("");
                  },
                })
              }
            >
              {t("transfer")}
            </Button>
          </>
        )}
      </CardBody>
    </Card>
  );
}
