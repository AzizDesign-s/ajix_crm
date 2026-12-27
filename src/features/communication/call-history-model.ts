import { parseListParams, type SearchParams } from "@/lib/list-params";

export const callDirections = ["inbound", "outbound", "unspecified"] as const;
export const communicationTabs = ["compose", "templates", "log", "calls"] as const;
export type CommunicationTab = (typeof communicationTabs)[number];

export function normalizeCommunicationTab(value: string | undefined, allowCallHistory: boolean): CommunicationTab {
  if (value === "calls") return allowCallHistory ? value : "compose";
  return value === "templates" || value === "log" ? value : "compose";
}

export function parseCallHistory(params: SearchParams) {
  const list = parseListParams(params, {
    sortable: ["completed_at"],
    defaultSort: "completed_at",
    filters: ["direction", "mine"],
  });
  return {
    ...list,
    directionFilter: callDirections.find((value) => list.filters.direction === value) ?? null,
    mine: list.filters.mine === "me",
  };
}
