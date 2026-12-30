"use server";
import { z } from "zod";
import { requirePlatformAction } from "@/lib/auth/platform";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";
import { announcementSchema } from "@/lib/validation/schemas";
import { announcementCopy } from "./announcement-copy";
const id = z.uuid();

export async function saveAnnouncementDraft(values: Record<string, unknown>, draftId?: string, locale = "en") {
  return runAction(async () => {
    const access = await requirePlatformAction("announcements.manage");
    const c = announcementCopy(locale);
    const data = parseInput(announcementSchema, { ...values, is_published: false });
    if (data.audience === "organization" && !data.organization_id)
      throw new ActionError(c.selectOrg, "validation", { organization_id: c.selectOrg });
    const db = await createClient();
    const previous = draftId
      ? unwrap(
          await db
            .from("platform_announcements")
            .select("*")
            .eq("id", id.parse(draftId))
            .eq("is_published", false)
            .single(),
        )
      : null;
    if (data.audience === "organization") {
      const org = unwrap(await db.from("organizations").select("id").eq("id", data.organization_id!).maybeSingle());
      if (!org) throw new ActionError(c.selectOrg, "validation", { organization_id: c.selectOrg });
    }
    const starts_at = data.starts_at ?? previous?.starts_at ?? new Date().toISOString();
    if (data.ends_at && Date.parse(data.ends_at) <= Date.parse(starts_at))
      throw new ActionError(c.beforeStart, "validation", { ends_at: c.beforeStart });
    const row = {
      ...data,
      starts_at,
      // Undefined keys are not sent, so a database without the Arabic columns still accepts English-only notices.
      title_ar: data.title_ar || (draftId && "title_ar" in (previous ?? {}) ? null : undefined),
      body_ar: data.body_ar || (draftId && "body_ar" in (previous ?? {}) ? null : undefined),
      ends_at: data.ends_at ?? null,
      organization_id: data.audience === "organization" ? data.organization_id : null,
    };
    if (draftId) {
      unwrap(
        await db
          .from("platform_announcements")
          .update(row)
          .eq("id", id.parse(draftId))
          .eq("is_published", false)
          .select("id")
          .single(),
      );
    } else {
      unwrap(await db.from("platform_announcements").insert({ ...row, created_by: access.userId }));
    }
    return undefined;
  });
}

export async function changeAnnouncementVisibility(announcementId: string, publish: boolean) {
  return runAction(async () => {
    await requirePlatformAction("announcements.manage");
    const db = await createClient();
    let q = db
      .from("platform_announcements")
      .update({ is_published: publish })
      .eq("id", id.parse(announcementId))
      .eq("is_published", !publish);
    if (publish) q = q.or("ends_at.is.null,ends_at.gt." + new Date().toISOString());
    unwrap(await q.select("id").single());
    return undefined;
  });
}

export async function removeAnnouncementDraft(announcementId: string) {
  return runAction(async () => {
    await requirePlatformAction("announcements.manage");
    const db = await createClient();
    unwrap(
      await db
        .from("platform_announcements")
        .delete()
        .eq("id", id.parse(announcementId))
        .eq("is_published", false)
        .select("id")
        .single(),
    );
    return undefined;
  });
}
