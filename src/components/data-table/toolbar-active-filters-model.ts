export type ToolbarFilter = {
  key: string;
  label: string;
  options: readonly { value: string; label: string; disabled?: boolean }[];
};

export function activeToolbarFilters(
  params: Pick<URLSearchParams, "get">,
  filters: readonly ToolbarFilter[],
  searchLabel?: string,
) {
  const active: { key: string; label: string; value: string; available: boolean }[] = [];
  const seen = new Set(["q", "page", "pageSize", "size", "sort", "dir", "order"]);
  if (searchLabel) {
    const query = params.get("q")?.trim();
    if (query) active.push({ key: "q", label: searchLabel, value: query, available: true });
  }
  for (const filter of filters) {
    if (seen.has(filter.key)) continue;
    seen.add(filter.key);
    const value = params.get(filter.key);
    if (!value) continue;
    const option = filter.options.find((row) => row.value === value && !row.disabled);
    active.push({ key: filter.key, label: filter.label, value: option?.label ?? "", available: Boolean(option) });
  }
  return active;
}

export function changeToolbarFilters(params: string, changes: Iterable<readonly [string, string | null]>) {
  const next = new URLSearchParams(params);
  for (const [key, value] of changes) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  // Filter changes invalidate the current page, but not sort or page size.
  next.set("page", "1");
  return next.toString();
}

// A logical filter may own several query keys (e.g. an AND/OR group or a date pair).
// The display summary comes from the server-validated parser, never the raw URL.
export type GroupedToolbarFilter = {
  id: string;
  label: string;
  keys: readonly string[];
  selection: { summary: string; signature: readonly (readonly [string, readonly string[]])[] } | null;
};

export function describeGroupedToolbarFilter(
  id: string,
  label: string,
  keys: readonly string[],
  params: Pick<URLSearchParams, "getAll">,
  validatedSummary: string | null,
): GroupedToolbarFilter {
  return {
    id,
    label,
    keys,
    selection: validatedSummary
      ? { summary: validatedSummary, signature: keys.map((key) => [key, params.getAll(key)] as const) }
      : null,
  };
}

export function activeGroupedToolbarFilters(
  params: Pick<URLSearchParams, "getAll">,
  groups: readonly GroupedToolbarFilter[],
  occupied: readonly string[] = [],
) {
  const seen = new Set(["q", "page", "pageSize", "size", "sort", "dir", "order", "view", ...occupied]);
  const ids = new Set<string>();
  const active: { key: string; label: string; value: string; available: boolean; keys: readonly string[] }[] = [];
  for (const group of groups) {
    if (
      ids.has(group.id) ||
      !group.keys.length ||
      new Set(group.keys).size !== group.keys.length ||
      group.keys.some((key) => seen.has(key))
    )
      continue;
    ids.add(group.id);
    group.keys.forEach((key) => seen.add(key));
    if (!group.keys.some((key) => params.getAll(key).length > 0)) continue;
    // Navigation can change before fresh server props arrive. Never display
    // the old validated labels against a different/injected query signature.
    const available =
      !!group.selection &&
      group.selection.signature.length === group.keys.length &&
      group.selection.signature.every(
        ([key, values], index) =>
          key === group.keys[index] && JSON.stringify(params.getAll(key)) === JSON.stringify(values),
      );
    active.push({
      key: "group:" + group.id,
      label: group.label,
      keys: group.keys,
      value: available ? group.selection!.summary : "",
      available,
    });
  }
  return active;
}

export function activeToolbarChips(
  params: Pick<URLSearchParams, "get" | "getAll">,
  filters: readonly ToolbarFilter[],
  searchLabel: string | undefined,
  groups: readonly GroupedToolbarFilter[],
) {
  const simple = activeToolbarFilters(params, filters, searchLabel).map((item) => ({ ...item, keys: [item.key] }));
  return [
    ...simple,
    ...activeGroupedToolbarFilters(
      params,
      groups,
      simple.map((item) => item.key),
    ),
  ];
}

export function clearToolbarChips(params: string, chips: readonly { keys: readonly string[] }[]) {
  const keys = [...new Set(chips.flatMap((chip) => chip.keys))];
  return changeToolbarFilters(
    params,
    keys.map((key) => [key, null] as const),
  );
}
