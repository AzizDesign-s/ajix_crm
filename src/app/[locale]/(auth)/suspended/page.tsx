import { PauseCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { ClosedWorkspaceCard } from "@/features/auth/closed-workspace-card";
import { closedWorkspacesSchema } from "@/features/auth/closed-workspace-model";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { StatusPage } from "../status-page";

const REASONS = [
  "organization_suspended",
  "organization_archived",
  "subscription_inactive",
  "membership_deactivated",
] as const;

export default async function SuspendedPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getTranslations("auth");
  const reason = first((await searchParams).reason);
  const signedIn = Boolean(await getAccessSummary());
  const db = signedIn ? await createClient() : null;
  const closed = closedWorkspacesSchema.safeParse((await db?.rpc("my_closed_workspaces"))?.data);
  const workspaces = closed.success ? closed.data : [];
  const known = REASONS.find((r) => r === reason);
  return (
    <StatusPage
      icon={<PauseCircle />}
      tone="stop"
      title={t("suspendedTitle")}
      body={known ? t(`reason_${known}`) : t("suspendedBody")}
      action={
        signedIn ? (
          <div className="grid gap-4">
            {workspaces.map((workspace) => (
              <ClosedWorkspaceCard key={workspace.id} workspace={workspace} />
            ))}
            <SignOutButton />
          </div>
        ) : (
          <Link href="/login" className={buttonClass("outline", "lg", "w-full")}>
            {t("backToLogin")}
          </Link>
        )
      }
    />
  );
}
