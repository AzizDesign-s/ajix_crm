import { readTwoFactorBlocks, resolveWorkspace } from "@/lib/auth/workspace";
import { Alert } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { getAccessSummary } from "@/lib/auth/session";
import { go } from "@/lib/auth/redirect";
import { readWorkspaceSelectorChoices } from "@/lib/auth/workspace-selector-preference";
import { WorkspaceSelectorCards } from "@/features/profile/workspace-selector-cards";
export default async function WorkspacesPage() {
  const summary = await getAccessSummary();
  if (!summary) return go("/login");
  const t = await getTranslations("workspaceSelectorPreferences");
  const choices = await readWorkspaceSelectorChoices(summary.organizations);
  const [resolved, blocks] = await Promise.all([resolveWorkspace(), readTwoFactorBlocks()]);
  const locked = summary.organizations.filter(({ id }) => blocks.includes(id)).map(({ name }) => name);
  const active = resolved.ok ? resolved.ctx.organization.id : undefined;
  return (
    <main className="min-h-screen bg-background px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="space-y-2">
          <p className="text-xs font-semibold text-primary">AJIX CRM</p>
          <h1 className="text-2xl font-semibold sm:text-3xl">{t("title")}</h1>
          <p className="max-w-xl text-sm text-muted">{t("description")}</p>
        </header>
        {locked.length ? (
          <Alert tone="warning">
            <p>{t("twoFactorNeeded", { names: locked.join(", ") })}</p>
            <Link href="/mfa?next=%2Fworkspaces" className={buttonClass("outline", "sm", "mt-2")}>
              {t("verify")}
            </Link>
          </Alert>
        ) : null}
        <WorkspaceSelectorCards choices={choices} currentId={active} />
      </div>
    </main>
  );
}
