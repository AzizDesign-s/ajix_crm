"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { getInvitationPreview } from "./actions";
import { AcceptInviteForm } from "./components";
import { fragmentInviteToken } from "./invite-fragment";

export function FragmentInviteForm({ signedInEmail }: { signedInEmail: string | null }) {
  const t = useTranslations("auth");
  const [result, setResult] = useState<{
    token: string;
    invitation: NonNullable<Awaited<ReturnType<typeof getInvitationPreview>>>;
  } | null>();
  useEffect(() => {
    let active = true;
    const token = fragmentInviteToken(window.location.hash);
    void (async () => {
      const invitation = token ? await getInvitationPreview(token).catch(() => null) : null;
      if (active)
        setResult(
          token && invitation?.status === "pending" && invitation.kind === "organization"
            ? { token, invitation }
            : null,
        );
    })();
    return () => {
      active = false;
    };
  }, []);
  if (result === undefined)
    return (
      <p role="status" className="text-sm text-muted">
        {t("acceptInvite")}
      </p>
    );
  if (!result)
    return (
      <div className="space-y-4">
        <Alert tone="danger">{t("inviteInvalid")}</Alert>
        <Link href="/login" className="text-sm font-medium text-primary hover:underline">
          {t("backToLogin")}
        </Link>
      </div>
    );
  return (
    <AcceptInviteForm token={result.token} invitation={result.invitation} signedInEmail={signedInEmail} useFragment />
  );
}
