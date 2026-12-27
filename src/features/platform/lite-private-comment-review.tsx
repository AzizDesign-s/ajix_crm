"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { formatDateTime } from "@/lib/utils";
import { previewLitePrivateCommentReview, saveLitePrivateCommentReview } from "./lite-private-comment-review-action";
import type { LiteCommentReviewSnapshot } from "./lite-private-comment-review-model";
import type { RestrictedMemberChoice } from "./restricted-member-license-model";

export function LitePrivateCommentReview({
  organization,
  subscription,
  members,
}: {
  organization: string;
  subscription: string;
  members: RestrictedMemberChoice[];
}) {
  const t = useTranslations("litePrivateCommentReview");
  const tc = useTranslations("common");
  const locale = useLocale();
  const { run, pending } = useAction();
  const [member, setMember] = useState("");
  const [snapshot, setSnapshot] = useState<LiteCommentReviewSnapshot | null>(null);
  const options = members
    .filter((m) => m.license_key === "lite")
    .map((m) => ({ value: m.id, label: m.name || t("unnamed") }));
  if (!options.length) return null;
  const selection = { organization, subscription, member };
  function save(enable: boolean) {
    if (!snapshot) return false;
    return run(() => saveLitePrivateCommentReview({ ...selection, enable, snapshot, confirmed: true }), {
      refresh: false,
      onSuccess: () => setSnapshot(null),
    }).then((ok) => {
      if (!ok) setSnapshot(null);
      return ok;
    });
  }
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-4">
        <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <FormField label={t("member")}>
            <Select
              options={options}
              placeholder={t("choose")}
              value={member}
              disabled={pending}
              onChange={(e) => {
                setMember(e.target.value);
                setSnapshot(null);
              }}
            />
          </FormField>
          <Button
            size="sm"
            variant="outline"
            loading={pending && !snapshot}
            disabled={!member}
            onClick={() => {
              setSnapshot(null);
              void run(() => previewLitePrivateCommentReview(selection), { refresh: false, onSuccess: setSnapshot });
            }}
          >
            {t("preview")}
          </Button>
        </div>
        {snapshot ? (
          <>
            <dl className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">{t("configured")}</dt>
                <dd className="mt-1">
                  <Badge>{snapshot.configured ? t("on") : t("off")}</Badge>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{t("version")}</dt>
                <dd className="text-sm break-all">
                  <bdi>{snapshot.version}</bdi>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{t("approval")}</dt>
                <dd className="text-sm">{formatDateTime(snapshot.approval, locale, "UTC")} UTC</dd>
              </div>
              {snapshot.reviewed_at ? (
                <div>
                  <dt className="text-xs text-muted">{t("reviewed")}</dt>
                  <dd className="text-sm">{formatDateTime(snapshot.reviewed_at, locale, "UTC")} UTC</dd>
                </div>
              ) : null}
            </dl>
            <Alert tone={snapshot.state === "eligible" ? "info" : "warning"}>{t(snapshot.state)}</Alert>
            {snapshot.state === "eligible" && (!snapshot.configured || !snapshot.reviewed_at) ? (
              <ConfirmDialog
                title={t("enable")}
                body={t("confirmEnable")}
                confirmLabel={t("enable")}
                cancelLabel={tc("cancel")}
                trigger={<Button disabled={pending}>{t("enable")}</Button>}
                onConfirm={() => save(true)}
              />
            ) : null}
            {snapshot.configured ? (
              <ConfirmDialog
                title={t("revoke")}
                body={t("confirmRevoke")}
                confirmLabel={t("revoke")}
                cancelLabel={tc("cancel")}
                destructive
                trigger={
                  <Button disabled={pending} variant="danger-outline">
                    {t("revoke")}
                  </Button>
                }
                onConfirm={() => save(false)}
              />
            ) : null}
          </>
        ) : null}
      </CardBody>
    </Card>
  );
}
