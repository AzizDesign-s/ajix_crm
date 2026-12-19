export function getListDestination(pathname: string, query: string, patch: Record<string, string>) {
  const next = new URLSearchParams(query);
  for (const [key, value] of Object.entries(patch)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  const queryString = next.toString();
  return queryString ? pathname + "?" + queryString : pathname;
}

export function listPageWindow(page: number, size: number, total: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pages);
  const from = total === 0 || page > pages ? 0 : (current - 1) * size + 1;
  const to = from === 0 ? 0 : Math.min(total, current * size);
  const selected =
    pages < 7
      ? Array.from({ length: pages }, (_, i) => i + 1)
      : [...new Set([1, Math.max(1, current - 1), current, Math.min(pages, current + 1), pages])].sort((a, b) => a - b);
  const window: (number | string)[] = [];
  for (const n of selected) {
    const old = window.at(-1);
    if (typeof old === "number" && n - old > 1) window.push("gap-" + n);
    window.push(n);
  }
  return { current, pages, from, to, window };
}
