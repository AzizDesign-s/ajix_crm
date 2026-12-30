export function dashboardBrowserKey(organizationId: string, userId: string) {
  return ["ajix-workspace-dashboard", "v1", organizationId, userId].map(encodeURIComponent).join(":");
}

export const panelCharts = ["bar", "stacked", "line", "donut", "funnel", "table"] as const;
export type PanelChart = (typeof panelCharts)[number];
export type PanelMetric = "count" | "value";
export const panelDays = [7, 30, 90, 365] as const;
export type PanelDays = (typeof panelDays)[number];
export const panelRowLimits = [3, 5, 10] as const;
export type PanelRowLimit = (typeof panelRowLimits)[number];
export const PANEL_CARD = /^[A-Za-z_]{1,40}$/;
/** Panels without a chart, and what each of them can change besides its title. */
export const plainPanels: Record<string, "cards" | "rows" | "title"> = {
  "lead-metrics": "cards",
  "deal-metrics": "cards",
  "quote-metrics": "cards",
  "activity-metrics": "cards",
  agenda: "rows",
  leaderboard: "rows",
  recent: "rows",
  approvals: "rows",
  notifications: "rows",
  "directory-metrics": "title",
  "subscription-capacity": "title",
  "monthly-target": "title",
};
export type PanelOptions = {
  title?: string;
  chart?: PanelChart;
  legend?: boolean;
  metric?: PanelMetric;
  days?: PanelDays;
  /** Whose records count: "owner:", "team:" or "department:" followed by its identifier. */
  who?: string;
  target?: number;
  /** Below this percentage of the target the panel shows a warning. */
  warn?: number;
  /** Also show the same number of days before the panel's period. */
  compare?: boolean;
  /** Lists: how many rows to show at most. */
  rows?: PanelRowLimit;
  /** Number cards: the cards to leave out. */
  skip?: string[];
};
export type WidgetLayout = {
  order: string[];
  hidden: string[];
  wide?: string[];
  options?: Record<string, PanelOptions>;
};

/** Panels drawn from a simple list of values, and the chart types that suit each of them. */
export const chartPanels: Record<string, readonly PanelChart[]> = {
  pipeline: ["bar", "donut", "funnel", "table"],
  "lead-status": ["bar", "donut", "funnel", "table"],
  "lead-sources": ["table", "bar", "stacked", "donut"],
  "won-trend": ["line", "bar", "table"],
  "lead-conversion": ["donut", "bar", "stacked", "funnel", "table"],
  "employee-performance": ["bar", "donut", "table"],
  "team-performance": ["bar", "donut", "table"],
  "department-performance": ["bar", "donut", "table"],
  "branch-performance": ["bar", "donut", "table"],
  "campaign-performance": ["table", "bar", "stacked", "donut"],
};
/** Panels that wait in the library until someone adds them, so existing dashboards stay as they are. */
export const optionalPanelIds = [
  "employee-performance",
  "team-performance",
  "department-performance",
  "branch-performance",
  "campaign-performance",
] as const;
export const isOptionalPanel = (id: string) => optionalPanelIds.some((panel) => panel === panelBase(id));
/** What each panel can narrow. The rest always follow the dashboard's own period or show the current state. */
export const panelSettings: Record<string, { entity: "lead" | "deal"; metric?: true; days?: true }> = {
  pipeline: { entity: "deal", metric: true },
  "won-trend": { entity: "deal", metric: true },
  "lead-status": { entity: "lead" },
  "lead-sources": { entity: "lead", days: true },
  "lead-conversion": { entity: "lead", days: true },
  "employee-performance": { entity: "deal", metric: true, days: true },
  "team-performance": { entity: "deal", metric: true, days: true },
  "department-performance": { entity: "deal", metric: true, days: true },
  "branch-performance": { entity: "deal", metric: true, days: true },
  "campaign-performance": { entity: "lead", days: true },
};
export const PANEL_WHO = /^(owner|team|department):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const MAX_PANEL_TARGET = 1_000_000_000_000;
const COPY = "~2";
export const panelBase = (id: string) => (id.endsWith(COPY) ? id.slice(0, -COPY.length) : id);
export const panelCopyId = (id: string) => (Object.hasOwn(chartPanels, id) ? id + COPY : null);
export const chartTypesFor = (id: string) =>
  Object.hasOwn(chartPanels, panelBase(id)) ? chartPanels[panelBase(id)]! : [];

export function cleanPanelOptions(id: string, input: unknown): PanelOptions | null {
  const types = chartTypesFor(id);
  const plain = Object.hasOwn(plainPanels, id) ? plainPanels[id] : undefined;
  if ((!types.length && !plain) || !input || typeof input !== "object") return null;
  const value = input as Record<string, unknown>;
  const title = typeof value.title === "string" ? value.title.trim().slice(0, 60) : "";
  if (plain) {
    const rows = plain === "rows" ? panelRowLimits.find((limit) => limit === value.rows) : undefined;
    const skip =
      plain === "cards" && Array.isArray(value.skip)
        ? [...new Set(value.skip.filter((card): card is string => typeof card === "string" && PANEL_CARD.test(card)))]
        : [];
    const own: PanelOptions = {
      ...(title ? { title } : {}),
      ...(rows ? { rows } : {}),
      ...(skip.length ? { skip: skip.slice(0, 12) } : {}),
    };
    return Object.keys(own).length ? own : null;
  }
  const chart = types.find((type) => type === value.chart);
  const settings = panelSettings[panelBase(id)]!;
  const metric = settings.metric && (value.metric === "count" || value.metric === "value") ? value.metric : null;
  const days = settings.days ? panelDays.find((day) => day === value.days) : undefined;
  const who = typeof value.who === "string" && PANEL_WHO.test(value.who) ? value.who : null;
  const target =
    typeof value.target === "number" && value.target > 0 && value.target <= MAX_PANEL_TARGET ? value.target : null;
  const warn =
    target && Number.isInteger(value.warn) && Number(value.warn) >= 1 && Number(value.warn) <= 99
      ? Number(value.warn)
      : null;
  const options: PanelOptions = {
    ...(title ? { title } : {}),
    ...(chart ? { chart } : {}),
    ...(typeof value.legend === "boolean" ? { legend: value.legend } : {}),
    ...(metric ? { metric } : {}),
    ...(days ? { days } : {}),
    ...(who ? { who } : {}),
    ...(target ? { target } : {}),
    ...(warn ? { warn } : {}),
    ...(settings.days && value.compare === true ? { compare: true } : {}),
  };
  return Object.keys(options).length ? options : null;
}

export function dashboardWidgetLayout(raw: string, permitted: readonly string[]): WidgetLayout {
  const standard = permitted.filter((id) => !isOptionalPanel(id));
  const fallback = { order: standard, hidden: [] as string[] };
  if (!raw || raw.length > 8192) return fallback;
  try {
    const value = JSON.parse(raw) as { order?: unknown; hidden?: unknown; wide?: unknown; options?: unknown };
    const available = new Set([...permitted, ...permitted.flatMap((id) => panelCopyId(id) ?? [])]);
    const clean = (candidate: unknown) =>
      Array.isArray(candidate)
        ? [...new Set(candidate.filter((id): id is string => typeof id === "string" && available.has(id)))]
        : [];
    const chosen = clean(value.order);
    const known = new Set(chosen);
    const order = [...chosen, ...standard.filter((id) => !known.has(id))];
    const placed = (id: string) => order.includes(id);
    const hidden = clean(value.hidden).filter(placed);
    const wide = clean(value.wide).filter(placed);
    const saved = value.options && typeof value.options === "object" ? (value.options as Record<string, unknown>) : {};
    const options = Object.fromEntries(
      order.flatMap((id) => {
        const cleaned = Object.hasOwn(saved, id) ? cleanPanelOptions(id, saved[id]) : null;
        return cleaned ? [[id, cleaned]] : [];
      }),
    );
    return {
      order,
      hidden,
      ...(wide.length ? { wide } : {}),
      ...(Object.keys(options).length ? { options } : {}),
    };
  } catch {
    return fallback;
  }
}

/** Keep temporary focused panels within the current visible, authorized layout. */
export function dashboardFocusedWidget(
  focus: { scope: string; id: string } | null,
  scope: string,
  layout: WidgetLayout,
) {
  return focus?.scope === scope && layout.order.includes(focus.id) && !layout.hidden.includes(focus.id)
    ? focus.id
    : null;
}

export function dashboardPreviewCanApply(draft: { scope: string; base: string }, scope: string, current: string) {
  return draft.scope === scope && draft.base === current;
}

/** The numbers most people look at every day. The other cards stay one press away. */
const starterCards = [
  "newLeads",
  "conversionRate",
  "pipelineValue",
  "wonValue",
  "pendingApproval",
  "awaitingCustomer",
  "openInvoices",
  "overdueInvoices",
  "upcomingActivities",
  "overdueTasks",
];
const starterHidden = ["lead-conversion", "directory-metrics", "subscription-capacity"];

/** What a person sees before choosing a layout: ten number cards at most, then the main panels. */
export function starterLayout(widgets: readonly { id: string; cards?: readonly { id: string }[] }[]): WidgetLayout {
  const order = widgets.map(({ id }) => id).filter((id) => !isOptionalPanel(id));
  const options = Object.fromEntries(
    widgets.flatMap(({ id, cards }) => {
      const skip = (cards ?? []).map((card) => card.id).filter((card) => !starterCards.includes(card));
      return skip.length && skip.length < (cards ?? []).length ? [[id, { skip: skip.slice(0, 12) }]] : [];
    }),
  );
  return { order, hidden: starterHidden.filter((id) => order.includes(id)), options };
}
