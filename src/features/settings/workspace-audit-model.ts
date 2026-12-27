import { z } from "zod";
import { auditQuery } from "@/features/platform/audit-view-model";
import { PAGE_SIZES } from "@/config/site";
import { first, type SearchParams } from "@/lib/list-params";
import { auditAreas, auditEvents, type AuditArea, type AuditEvent } from "./workspace-audit-changes";

/** The most events one audit file may hold. */
export const AUDIT_EXPORT_LIMIT = 5000;

export function workspaceAuditQuery(params: SearchParams) {
  const scoped = {
    actor_type: params.actor_type,
    from: params.from,
    to: params.to,
    page: params.page,
    size: params.size,
  };
  const query = auditQuery(scoped);
  const actorRaw = first(params.actor_id);
  const actor = actorRaw ? z.uuid().safeParse(actorRaw) : null;
  const page = first(params.page);
  const size = first(params.size);
  // Workspace scope is fixed by the server. Never accept a client-supplied scope,
  // organization, or unrestricted search over audit change payloads.
  const area = first(params.area) ?? "";
  const event = first(params.event) ?? "";
  const knownArea = Object.hasOwn(auditAreas, area) ? (area as AuditArea) : null;
  const knownEvent = Object.hasOwn(auditEvents, event) ? (event as AuditEvent) : null;
  const invalid =
    Array.isArray(params.area) ||
    Array.isArray(params.event) ||
    Boolean((area && !knownArea) || (event && !knownEvent)) ||
    query.invalidFilters ||
    query.invalidDate ||
    Array.isArray(params.actor_id) ||
    Boolean(actor && !actor.success) ||
    Object.values(scoped).some(Array.isArray) ||
    ["scope", "organization_id", "q"].some((key) => params[key] !== undefined && params[key] !== "") ||
    Boolean(page && (!/^[1-9][0-9]{0,4}$/.test(page) || Number(page) > 10000)) ||
    Boolean(size && !PAGE_SIZES.some((n) => String(n) === size));
  return {
    invalid,
    capped: query.list.from > 100000,
    list: query.list,
    actorType: query.rpcParameters.actor_type,
    actorId: actor?.success ? actor.data : null,
    area: knownArea,
    event: knownEvent,
    from: query.rpcParameters.from ? `${query.rpcParameters.from}T00:00:00Z` : null,
    through: query.rpcParameters.to ? `${query.rpcParameters.to}T23:59:59.999999Z` : null,
    filtered: Boolean(
      actor?.success ||
      knownArea ||
      knownEvent ||
      query.rpcParameters.actor_type ||
      query.rpcParameters.from ||
      query.rpcParameters.to,
    ),
  };
}
