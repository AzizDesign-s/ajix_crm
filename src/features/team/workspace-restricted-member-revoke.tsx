"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import { revokeWorkspaceRestrictedMember } from "./workspace-restricted-member-revoke-action";
import { restrictedRevokeCopy, restrictedRevokeState } from "./workspace-restricted-member-revoke-model";

export function WorkspaceRestrictedMemberRevoke({
  member,
  license,
  raw,
}: {
  member: string;
  license: "lite" | "billing";
  raw: unknown;
}) {
  const t = restrictedRevokeCopy[useLocale() === "ar" ? "ar" : "en"];
  const { run, pending } = useAction();
  const [confirmed, setConfirmed] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const state = revoked ? "revoked" : restrictedRevokeState(raw);
  return (
    <Card>
      <CardHeader title={t.title} description={t.description} />
      <CardBody className="space-y-4">
        {state === "ready" ? (
          <>
            <p className="text-sm text-muted">{t.ready}</p>
            <Checkbox
              label={t.confirm}
              checked={confirmed}
              disabled={pending}
              onCheckedChange={(v) => setConfirmed(v === true)}
            />
            <Button
              variant="danger-outline"
              size="sm"
              disabled={!confirmed}
              loading={pending}
              onClick={() =>
                void run(() => revokeWorkspaceRestrictedMember({ member, license, confirmed }), {
                  onSuccess: () => {
                    setRevoked(true);
                    setConfirmed(false);
                  },
                  refresh: true,
                })
              }
            >
              {t.button}
            </Button>
          </>
        ) : (
          <Alert tone={state === "revoked" ? "success" : "warning"}>{t[state]}</Alert>
        )}
        {state === "work_reassignment_required" ? (
          <Link href="/app/team" className="text-sm text-primary underline">
            {t.review}
          </Link>
        ) : null}
      </CardBody>
    </Card>
  );
}
