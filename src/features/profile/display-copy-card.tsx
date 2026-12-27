import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { DisplayCopyControls } from "./display-copy-controls";

const stored = z.object({ choices: z.record(z.string(), z.string()), saved_at: z.string() }).nullable();

export async function DisplayCopyCard() {
  const [ctx, t, locale] = await Promise.all([getWorkspace(), getTranslations("displayCopy"), getLocale()]);
  const { data, error } = await (await createClient()).rpc("workspace_display_copy", { p_org: ctx.organization.id });
  const copy = stored.safeParse(data);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-3">
        {error || !copy.success ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : (
          <>
            <p className="text-sm text-muted">
              {copy.data
                ? t("savedAt", { date: formatDateTime(copy.data.saved_at, locale, ctx.organization.timezone) })
                : t("none")}
            </p>
            <DisplayCopyControls org={ctx.organization.id} user={ctx.userId} copy={copy.data?.choices ?? null} />
          </>
        )}
      </CardBody>
    </Card>
  );
}
