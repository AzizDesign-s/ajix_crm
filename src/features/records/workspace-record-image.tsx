import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import {
  recordImageKind,
  recordImageProjection,
  recordImageChoice,
  type ImageKind,
} from "./workspace-record-image-model";
import { WorkspaceRecordRaster } from "./workspace-record-raster";
import { WorkspaceRecordImageForm } from "./workspace-record-image-form";
import { documentPreviewMaxBytes, workspaceDocumentPreviewType } from "./workspace-document-preview-model";
export async function WorkspaceRecordImage({ ctx, kind, id }: { ctx: WorkspaceContext; kind: ImageKind; id: string }) {
  const shape = recordImageKind[kind];
  if (
    !can(ctx, shape.module + ".read") ||
    fieldAccess(ctx, kind, shape.field) === "hidden" ||
    fieldAccess(ctx, kind, "id") === "hidden"
  )
    return null;
  const [db, t] = await Promise.all([createClient(), getTranslations("recordImage")]);
  const res = await db.rpc("workspace_record_image", { p_org: ctx.organization.id, p_kind: kind, p_record: id });
  if (!res.error && res.data === null) return null;
  const state = recordImageProjection.safeParse(res.data);
  if (!state.success || res.error)
    return (
      <Card>
        <CardHeader title={t(shape.field)} />
        <CardBody>
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        </CardBody>
      </Card>
    );
  const selected = state.data.attachmentId;
  const editable = state.data.editable;
  const candidates = () =>
    db
      .from("attachments")
      .select("id,file_name,mime_type,size_bytes")
      .eq("organization_id", ctx.organization.id)
      .eq(shape.parent, id)
      .is("deleted_at", null)
      .in("mime_type", ["image/png", "image/jpeg", "image/webp"])
      .lte("size_bytes", documentPreviewMaxBytes);
  const [choiceResult, currentResult] = await Promise.all([
    editable
      ? candidates().order("created_at", { ascending: false }).order("id").limit(101)
      : Promise.resolve({ data: [], error: null }),
    selected ? candidates().eq("id", selected).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  const choicesParsed = z.array(recordImageChoice).safeParse(choiceResult.data);
  const currentParsed = recordImageChoice.safeParse(currentResult.data);
  const current =
    !currentResult.error &&
    currentParsed.success &&
    workspaceDocumentPreviewType(currentParsed.data.mime_type, currentParsed.data.size_bytes)
      ? currentParsed.data
      : null;
  const choices = choicesParsed.success
    ? choicesParsed.data.filter((x) => workspaceDocumentPreviewType(x.mime_type, x.size_bytes)).slice(0, 100)
    : [];
  if (current && !choices.some((x) => x.id === current.id)) choices.push(current);
  return (
    <Card>
      <CardHeader title={t(shape.field)} />
      <CardBody className="min-w-0 space-y-3">
        {current ? (
          <WorkspaceRecordRaster key={current.id} id={current.id} alt={t(shape.field)} />
        ) : (
          <p className="text-sm text-muted">{t("none")}</p>
        )}
        {editable ? (
          choiceResult.error || !choicesParsed.success ? (
            <p role="status" className="text-sm text-muted">
              {t("unavailable")}
            </p>
          ) : (
            <Disclosure label={t("change")} className="-ms-2">
              <WorkspaceRecordImageForm
                key={state.data.revision}
                org={ctx.organization.id}
                kind={kind}
                id={id}
                revision={state.data.revision}
                current={current?.id ?? null}
                choices={choices}
                limited={choicesParsed.data.length > 100}
              />
            </Disclosure>
          )
        ) : null}
      </CardBody>
    </Card>
  );
}
