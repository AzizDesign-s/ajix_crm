import { NextResponse } from "next/server";
import { integrations } from "@/config/server-env";
import { isSameOrigin } from "@/lib/security/same-origin";
import { publicEnv } from "@/config/env";
import { getAccessSummary } from "@/lib/auth/session";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { putPrivateSupportDocument } from "@/features/support/ticket-document-ingress";
import {
  readBoundedSupportBody,
  supportUploadLimit,
  uploadScope,
} from "@/features/support/ticket-document-ingress-model";

const reply = (result: string, status: number) =>
  NextResponse.json({ result }, { status, headers: { "Cache-Control": "private, no-store" } });
export async function POST(request: Request) {
  if (!isSameOrigin(request, publicEnv.NEXT_PUBLIC_APP_URL)) return reply("forbidden", 403);
  if (!integrations.serviceRole) return reply("unavailable", 503);
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode");
  if (mode !== "customer" && mode !== "platform") return reply("invalid", 400);
  const scope = uploadScope.safeParse({
    organization: url.searchParams.get("org"),
    ticket: url.searchParams.get("ticket"),
    platform: mode === "platform",
    visibility: url.searchParams.get("visibility"),
  });
  if (!scope.success) return reply("invalid", 400);
  if (!(await getAccessSummary())) return reply("forbidden", 403);
  if (!scope.data.platform) {
    const workspace = await resolveWorkspace();
    if (
      !workspace.ok ||
      workspace.ctx.organization.id !== scope.data.organization ||
      workspace.ctx.accessLevel !== "write"
    )
      return reply("forbidden", 403);
  }
  const declared = request.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > supportUploadLimit)) return reply("too_large", 413);
  if (request.headers.has("content-encoding") && request.headers.get("content-encoding") !== "identity")
    return reply("invalid", 400);
  try {
    const name = decodeURIComponent(request.headers.get("x-attachment-name") ?? "");
    const data = await readBoundedSupportBody(request.body);
    if (!data) return reply("too_large", 413);
    if (declared && Number(declared) !== data.length) return reply("invalid", 400);
    const result = await putPrivateSupportDocument(scope.data, name, request.headers.get("content-type") ?? "", data);
    return reply(
      result,
      { committed: 201, invalid: 400, forbidden: 403, busy: 409, quota: 409, unavailable: 503 }[result],
    );
  } catch {
    return reply("unavailable", 503);
  }
}
