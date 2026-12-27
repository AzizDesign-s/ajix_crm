import { z } from "zod";
import { can, canWrite, fieldAccess, type WorkspaceContext } from "@/lib/permissions";

export function linkedComposeHref(
  ctx: WorkspaceContext,
  kind: "lead" | "contact",
  id: string,
  active: boolean,
  contactable: boolean,
) {
  if (
    !active ||
    !contactable ||
    !can(ctx, `${kind}s.read`) ||
    !can(ctx, "communication.read") ||
    !canWrite(ctx, "communication.send") ||
    fieldAccess(ctx, kind, "email") === "hidden" ||
    fieldAccess(ctx, kind, "id") === "hidden" ||
    !z.uuid().safeParse(id).success
  )
    return null;
  return "/app/communication?recipient=" + encodeURIComponent((kind === "lead" ? "l:" : "c:") + id);
}
export function requestedLinkedRecipient(raw: string | undefined, options: readonly { value: string }[]) {
  if (!raw) return { selected: "", unavailable: false };
  const valid = /^[lc]:[0-9a-f-]{36}$/.test(raw) && z.uuid().safeParse(raw.slice(2)).success;
  const selected = valid && options.some((option) => option.value === raw) ? raw : "";
  return { selected, unavailable: !selected };
}
