"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { archiveDirectoryLocale, archiveRevision, type ArchiveDirectory } from "./contact-archive-model";

export async function setDirectoryArchive(
  directory: ArchiveDirectory,
  organizationId: string,
  id: string,
  revision: string,
  archive: boolean,
) {
  const validDirectory = z.enum(["contacts", "companies", "leads"]).safeParse(directory);
  if (!validDirectory.success) return { ok: false, error: (await getTranslations("common"))("unknownError") } as const;
  const t = await getTranslations(archiveDirectoryLocale(directory));
  const failed = { ok: false, error: t("failed") } as const;
  const workspace = await resolveWorkspace();
  if (
    !workspace.ok ||
    workspace.ctx.organization.id !== organizationId ||
    !canWrite(workspace.ctx, directory + ".update") ||
    !z.uuid().safeParse(id).success ||
    !archiveRevision.safeParse(revision).success ||
    typeof archive !== "boolean"
  )
    return failed;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    directory === "contacts"
      ? "set_workspace_contact_archive"
      : directory === "companies"
        ? "set_workspace_company_archive"
        : "set_workspace_lead_archive",
    {
      p_org: organizationId,
      p_id: id,
      p_expected: revision,
      p_archive: archive,
    },
  );
  if (error) return failed;
  if (data === "conflict") return { ok: false, error: t("conflict") } as const;
  if (data === "blocked") return { ok: false, error: t("blocked") } as const;
  if (data !== "saved" && data !== "unchanged") return failed;
  revalidatePath("/[locale]/app/" + directory, "page");
  revalidatePath("/[locale]/app/" + directory + "/[id]", "page");
  return {
    ok: true,
    data: undefined,
    message: t(data === "unchanged" ? "unchanged" : archive ? "archivedSuccess" : "restoredSuccess"),
  } as const;
}

export async function setContactArchive(organizationId: string, id: string, revision: string, archive: boolean) {
  return setDirectoryArchive("contacts", organizationId, id, revision, archive);
}
