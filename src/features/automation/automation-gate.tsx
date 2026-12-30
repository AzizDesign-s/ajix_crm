import { getTranslations } from "next-intl/server";
import { TwoFactorLink } from "@/components/shared/two-factor-link";
import { Alert } from "@/components/ui/feedback";
import { getAccessSummary } from "@/lib/auth/session";

/** What a person must do before a rule can be switched on, or null when nothing is missing. */
export async function AutomationGate({ admin, next }: { admin: boolean; next: string }) {
  const t = await getTranslations("automation");
  if (!admin) return <Alert tone="info">{t("adminOnly")}</Alert>;
  if ((await getAccessSummary())?.aal === "aal2") return null;
  return (
    <Alert tone="info" title={t("mfaTitle")}>
      <p>{t("mfaBody")}</p>
      <div className="mt-3">
        <TwoFactorLink next={next} />
      </div>
    </Alert>
  );
}
