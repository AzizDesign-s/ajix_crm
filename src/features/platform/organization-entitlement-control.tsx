"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { getEntitlementPreview } from "./entitlement-preview-action";
import { EntitlementPreviewPanel } from "./entitlement-preview-panel";
import type { EntitlementPreview } from "./entitlement-preview-model";
import { setEntitlement } from "./actions";
import { organizationAdminCopy } from "./organization-admin-copy";

type Variant = "grant" | "revoke" | "clear";

export function OrganizationEntitlementControl({
  id,
  moduleKey,
  moduleName,
  value,
  available,
}: {
  id: string;
  moduleKey: string;
  moduleName: string;
  value: "grant" | "revoke" | null;
  available: boolean;
}) {
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const locale = useLocale();
  const copy = organizationAdminCopy(locale);
  const [choice, setChoice] = useState<Variant | null>(null);
  const previewVersion = useRef(0);
  const [preview, setPreview] = useState<EntitlementPreview | null>();
  const [reason, setReason] = useState("");
  const { run, pending } = useAction();
  const labels = { grant: t("grant"), revoke: t("revoke"), clear: t("clearOverride") };
  return (
    <>
      <Select
        value={value ?? "clear"}
        className="w-48"
        disabled={pending}
        aria-label={copy.accessOverride + ": " + moduleName}
        options={[
          { value: "clear", label: labels.clear },
          { value: "grant", label: labels.grant, disabled: !available },
          { value: "revoke", label: labels.revoke },
        ]}
        onChange={(event) => {
          const target = event.target.value as Variant;
          if (target === (value ?? "clear") || (target === "grant" && !available)) return;
          setChoice(target);
          setPreview(undefined);
          const version = ++previewVersion.current;
          void getEntitlementPreview(id, moduleKey, target).then(
            (value) => {
              if (previewVersion.current === version) setPreview(value);
            },
            () => {
              if (previewVersion.current === version) setPreview(null);
            },
          );
          setReason("");
        }}
      />
      <Modal
        open={choice !== null}
        size="sm"
        onOpenChange={(open) => {
          if (!open && !pending) setChoice(null);
        }}
        title={choice ? labels[choice] + " · " + moduleName : copy.accessOverride}
        description={
          locale === "ar"
            ? "قد يغيّر هذا الإجراء وصول المؤسسة إلى هذه الوحدة."
            : "This may change the organization’s access to this module."
        }
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setChoice(null)}>
              {tc("cancel")}
            </Button>
            <Button
              variant={choice === "revoke" ? "danger" : "primary"}
              loading={pending}
              onClick={() => {
                if (choice)
                  void run(() => setEntitlement(id, moduleKey, choice, reason.trim()), {
                    onSuccess: () => setChoice(null),
                  });
              }}
            >
              {choice ? labels[choice] : tc("save")}
            </Button>
          </>
        }
      >
        {choice ? <EntitlementPreviewPanel value={preview} locale={locale} /> : null}
        <FormField label={tc("reason")}>
          <Textarea
            rows={3}
            value={reason}
            maxLength={500}
            disabled={pending}
            onChange={(event) => setReason(event.target.value)}
          />
        </FormField>
      </Modal>
    </>
  );
}
