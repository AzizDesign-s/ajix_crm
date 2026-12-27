/**
 * The address changes only after the next page has loaded. A second filter chosen before then has to build on the
 * first one, otherwise it would replace it.
 */
let waiting: { path: string; from: string; to: string; at: number } | null = null;

const LIMIT_MS = 10_000;

/** The query a new choice should build on: the one on its way, or the current one. */
export function pendingListQuery(path: string, current: string, now = Date.now()) {
  return waiting && waiting.path === path && waiting.from === current && now - waiting.at < LIMIT_MS
    ? waiting.to
    : current;
}

export function rememberListQuery(path: string, current: string, to: string, now = Date.now()) {
  waiting = { path, from: current, to, at: now };
}

/** Called whenever the address changes, so going back never brings an old choice with it. */
export function settleListQuery() {
  waiting = null;
}
