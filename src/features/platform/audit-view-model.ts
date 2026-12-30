import { z } from "zod";
import { first, parseListParams, type SearchParams } from "@/lib/list-params";
export const auditScopes = ["platform", "organization"] as const;
export const auditActorTypes = ["platform", "user", "support", "system", "integration"] as const;

const utcDate = z.iso.date();
function isDate(value: string): boolean {
  return !value.startsWith("0000-") && utcDate.safeParse(value).success;
}
const auditFilterKeys = ["scope", "actor_type", "from", "to", "q", "organization_id", "automatic"] as const;
const auditQueryKeys = [...auditFilterKeys, "page", "size", "sort", "dir"] as const;

export function auditQuery(input: SearchParams | URLSearchParams) {
  const params: SearchParams =
    input instanceof URLSearchParams
      ? Object.fromEntries(
          auditQueryKeys.flatMap((key) => {
            const values = input.getAll(key);
            if (!values.length) return [];
            return [[key, values.length === 1 ? values[0] : values]];
          }),
        )
      : input;
  const list = parseListParams(params, {
    sortable: ["created_at"],
    defaultSort: "created_at",
    filters: ["scope", "actor_type"],
  });
  const start = first(params.from) ?? "",
    end = first(params.to) ?? "";
  const organization = first(params.organization_id) ?? "";
  const organizationId = z.uuid().safeParse(organization);
  const invalidOrganization =
    "organization_id" in params && (!organizationId.success || Array.isArray(params.organization_id));
  const scope = auditScopes.find((x) => x === list.filters.scope) ?? null;
  const actor = auditActorTypes.find((x) => x === list.filters.actor_type) ?? null;
  const invalidFilters =
    auditFilterKeys.some((key) => key !== "organization_id" && Array.isArray(params[key])) ||
    Boolean((first(params.scope) && !scope) || (first(params.actor_type) && !actor));
  const showAutomatic = first(params.automatic) === "show" || Boolean(actor && actor !== "user" && actor !== "support");
  const invalidDate = Boolean((start && !isDate(start)) || (end && !isDate(end)) || (start && end && start > end));
  return {
    list,
    invalidDate,
    invalidOrganization,
    invalidFilters,
    start: start.slice(0, 10),
    end: end.slice(0, 10),
    showAutomatic,
    filtered: Boolean(scope || actor || start || end || list.q),
    rpcParameters: {
      scope,
      organization_id: organizationId.success && !invalidOrganization ? organizationId.data : null,
      actor_type: actor,
      automatic: showAutomatic ? null : ("hide" as const),
      q: list.q,
      from: start || null,
      to: end || null,
      limit: list.pageSize,
      offset: Math.min(100000, list.from),
    },
  };
}

const nullableText = z.string().nullable();
export const auditResultSchema = z.object({
  total: z.number().int().nonnegative(),
  rows: z.array(
    z.object({
      id: z.uuid(),
      created_at: z.string(),
      scope: z.enum(auditScopes),
      action: z.string(),
      entity_type: nullableText,
      entity_id: z.uuid().nullable(),
      actor_id: z.uuid().nullable(),
      actor_type: z.enum(auditActorTypes),
      organization_name: nullableText,
      has_organization: z.boolean(),
      request_id: nullableText,
      field_count: z.number().int().nonnegative(),
    }),
  ),
});
export type AuditEvent = z.infer<typeof auditResultSchema>["rows"][number];

/** Public-to-the-authorized-operator export projection; intentionally not every UI event field. */
export const auditCsvColumns = [
  "id",
  "created_at",
  "scope",
  "action",
  "entity_type",
  "actor_type",
  "organization_name",
  "field_count",
] as const;

export function auditCsvRows(events: readonly AuditEvent[]) {
  return events.map((entry) => Object.fromEntries(auditCsvColumns.map((column) => [column, entry[column]])));
}
