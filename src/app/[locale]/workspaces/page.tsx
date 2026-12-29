import { readTwoFactorBlocks, resolveWorkspace } from "@/lib/auth/workspace";
import { PublicFrame } from "@/components/layouts/public-frame";
import { Falcon } from "@/components/motion/falcon";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Alert } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { getAccessSummary } from "@/lib/auth/session";
import { go } from "@/lib/auth/redirect";
import { readWorkspaceSelectorChoices } from "@/lib/auth/workspace-selector-preference";
import { WorkspaceSelectorCards } from "@/features/profile/workspace-selector-cards";
export async function generateMetadata() {
  const t = await getTranslations("workspaceSelectorPreferences");
  return { title: t("title") };
}

export default async function WorkspacesPage() {
  const summary = await getAccessSummary();
  if (!summary) return go("/login");
  const t = await getTranslations("workspaceSelectorPreferences");
  const choices = await readWorkspaceSelectorChoices(summary.organizations);
  const [resolved, blocks] = await Promise.all([resolveWorkspace(), readTwoFactorBlocks()]);
  const locked = summary.organizations.filter(({ id }) => blocks.includes(id)).map(({ name }) => name);
  const active = resolved.ok ? resolved.ctx.organization.id : undefined;
  return (
    <PublicFrame>
      <header className="hero dark flex flex-wrap items-center gap-4 p-5 sm:gap-6 sm:p-8">
        <Falcon className="size-20 sm:size-28" />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("title")}</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted">{t("description")}</p>
        </div>
        <SignOutButton compact />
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
    </PublicFrame>
  );
}
