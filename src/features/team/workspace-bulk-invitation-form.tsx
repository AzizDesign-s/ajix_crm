"use client";

import { Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { issueWorkspaceBulkInvitation, previewWorkspaceBulkInvitation } from "./workspace-bulk-invitation-action";
import { parseBulkEmails, type BulkInviteLink, type BulkInvitePreview } from "./workspace-bulk-invitation";

export function WorkspaceBulkInvitationForm({
  roles,
  teams,
  lockedTeam,
}: {
  roles: Option[];
  teams: Option[];
  lockedTeam: string | null;
}) {
  const t = useTranslations("workspaceBulkInvitation");
  const { run, pending } = useAction();
  const [emails, setEmails] = useState("");
  const [role, setRole] = useState("");
  const [team, setTeam] = useState(lockedTeam ?? "");
  const [review, setReview] = useState<BulkInvitePreview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [issued, setIssued] = useState<BulkInviteLink[] | null>(null);
  const reset = () => {
    setReview(null);
    setConfirmed(false);
  };
  if (issued)
    return (
      <Card>
        <CardHeader title={t("created")} description={t("privacy")} />
        <CardBody className="space-y-3">
          <Alert>{t("oneTime")}</Alert>
          {issued.map(({ email, link }) => (
            <div key={email} className="flex min-w-0 items-end gap-2">
              <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">
                <bdi className="break-all">{email}</bdi>
                <Input value={link} readOnly dir="ltr" className="min-w-0 font-mono text-xs" />
              </label>
              <Button
                variant="outline"
                size="icon"
                aria-label={t("copyNamed", { email })}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    toast.success(t("copied"));
                  } catch {
                    toast.error(t("copyFailed"));
                  }
                }}
              >
                <Copy />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            onClick={() => {
              setIssued(null);
              setEmails("");
              reset();
            }}
          >
            {t("startAgain")}
          </Button>
        </CardBody>
      </Card>
    );
  const request = { role, team: team || null, emails };
  return (
    <Card>
      <CardHeader title={t("prepare")} description={t("privacy")} />
      <CardBody className="space-y-4">
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            reset();
            if (!parseBulkEmails(emails)) {
              toast.error(t("inputError"));
              return;
            }
            void run(() => previewWorkspaceBulkInvitation(request), { refresh: false, onSuccess: setReview });
          }}
        >
          <FormField label={t("emails")} hint={t("emailHint")} required className="sm:col-span-2">
            <Textarea
              rows={8}
              maxLength={5200}
              value={emails}
              dir="ltr"
              disabled={pending}
              onChange={(e) => {
                setEmails(e.target.value);
                reset();
              }}
            />
          </FormField>
          <FormField label={t("role")} required>
            <Select
              options={roles}
              placeholder={t("chooseRole")}
              value={role}
              required
              disabled={pending}
              onChange={(e) => {
                setRole(e.target.value);
                reset();
              }}
            />
          </FormField>
          <FormField label={t("team")}>
            <Select
              options={teams}
              placeholder={lockedTeam ? undefined : t("noTeam")}
              value={team}
              disabled={pending || Boolean(lockedTeam)}
              onChange={(e) => {
                setTeam(e.target.value);
                reset();
              }}
            />
          </FormField>
          <div>
            <Button loading={pending && !review} disabled={!role || !emails.trim()} type="submit">
              {t("preview")}
            </Button>
          </div>
        </form>
        {review ? (
          <div className="space-y-3 border-t border-border pt-4">
            <p className="text-sm text-muted">
              {!review.has_subscription
                ? t("noPlan")
                : review.available === null
                  ? t("noCap")
                  : t("capacity", { count: review.available })}
            </p>
            <ul className="divide-y divide-border">
              {review.rows.map(({ email, status }) => (
                <li key={email} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <bdi className="break-all">{email}</bdi>
                  <Badge tone={status === "ready" ? "green" : "amber"}>{t(status)}</Badge>
                </li>
              ))}
            </ul>
            {review.can_issue ? (
              <>
                <Checkbox
                  label={t("confirm", { count: review.rows.length })}
                  checked={confirmed}
                  onCheckedChange={(v) => setConfirmed(v === true)}
                  disabled={pending}
                />
                <Button
                  disabled={!confirmed}
                  loading={pending}
                  onClick={() => {
                    void run(() => issueWorkspaceBulkInvitation({ ...request, confirmed }), {
                      refresh: false,
                      onSuccess: setIssued,
                    }).then((ok) => {
                      if (!ok) reset();
                    });
                  }}
                >
                  {t("create")}
                </Button>
              </>
            ) : (
              <Alert tone="warning">{t("blocked")}</Alert>
            )}
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
