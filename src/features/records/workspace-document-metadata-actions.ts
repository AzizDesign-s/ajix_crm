"use server";

import { getTranslations } from "next-intl/server";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/errors";
import { memberNameMap } from "@/features/crm/lookups";
import {
  documentHistory,
  documentMetadataQuery,
  documentMetadataMutation,
  documentMetadataProjection,
  type DocumentHistory,
  type DocumentMetadata,
} from "./workspace-document-metadata-model";

export async function readDocumentMetadata(input: unknown): Promise<ActionResult<DocumentMetadata>> {
  const t = await getTranslations("workspaceDocumentMetadata");
  const parsed = documentMetadataQuery.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("invalid"), code: "validation" };
  try {
    const ctx = await getWorkspace();
    const d = parsed.data;
    if (ctx.organization.id !== d.workspaceId) return { ok: false, error: t("unavailable"), code: "forbidden" };
    const db = await createClient();
    const result = await db.rpc("workspace_attachment_metadata", {
      p_org: ctx.organization.id,
      p_attachment: d.attachmentId,
    });
    const proof = documentMetadataProjection.safeParse(result.data);
    if (result.error || !proof.success || proof.data.attachmentId !== d.attachmentId)
      return { ok: false, error: t("unavailable"), code: "forbidden" };
    return { ok: true, data: proof.data };
  } catch {
    return { ok: false, error: t("unavailable"), code: "unknown" };
  }
}

export async function readDocumentHistory(input: unknown): Promise<ActionResult<DocumentHistory>> {
  const t = await getTranslations("workspaceDocumentMetadata");
  const parsed = documentMetadataQuery.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("invalid"), code: "validation" };
  try {
    const ctx = await getWorkspace();
    if (ctx.organization.id !== parsed.data.workspaceId)
      return { ok: false, error: t("historyUnavailable"), code: "forbidden" };
    const db = await createClient();
    const [result, names] = await Promise.all([
      db.rpc("workspace_attachment_history", { p_org: ctx.organization.id, p_attachment: parsed.data.attachmentId }),
      memberNameMap(ctx.organization.id),
    ]);
    const rows = documentHistory.safeParse(result.data);
    if (result.error || !rows.success) return { ok: false, error: t("historyUnavailable"), code: "forbidden" };
    return {
      ok: true,
      data: rows.data.map(({ actorId, ...row }) => ({ ...row, actor: (actorId && names.get(actorId)) || null })),
    };
  } catch {
    return { ok: false, error: t("historyUnavailable"), code: "unknown" };
  }
}

export async function saveDocumentMetadata(input: unknown): Promise<ActionResult<DocumentMetadata>> {
  const t = await getTranslations("workspaceDocumentMetadata");
  const parsed = documentMetadataMutation.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("invalid"), code: "validation" };
  try {
    const ctx = await getWorkspace();
    const d = parsed.data;
    if (ctx.organization.id !== d.workspaceId || ctx.accessLevel !== "write")
      return { ok: false, error: t("unavailable"), code: "forbidden" };
    const db = await createClient();
    const result = await db.rpc("save_workspace_attachment_metadata", {
      p_org: ctx.organization.id,
      p_attachment: d.attachmentId,
      p_expected: d.expected,
      p_category: d.category,
      p_description: d.description,
    });
    if (result.error?.code === "40001") return { ok: false, error: t("stale"), code: "conflict" };
    const proof = documentMetadataProjection.safeParse(result.data);
    if (result.error || !proof.success || proof.data.attachmentId !== d.attachmentId)
      return { ok: false, error: t("unavailable"), code: "forbidden" };
    return { ok: true, data: proof.data, message: t("saved") };
  } catch {
    return { ok: false, error: t("unavailable"), code: "unknown" };
  }
}
