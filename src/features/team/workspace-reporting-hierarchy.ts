export type ReportingNode = { id: string; name: string | null; manager_id: string | null };
export type ReportingBranch = ReportingNode & { reports: ReportingBranch[] };

export function reportingForest(nodes: ReportingNode[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const branch = new Map<string, ReportingBranch>();
  const roots: ReportingBranch[] = [];
  for (const node of byId.values()) branch.set(node.id, { ...node, reports: [] });
  for (const node of branch.values()) {
    const manager = node.manager_id ? branch.get(node.manager_id) : undefined;
    if (!manager) {
      roots.push(node);
      continue;
    }
    const visited = new Set([node.id]);
    let next: ReportingNode | undefined = manager;
    while (next && !visited.has(next.id) && visited.size <= 16) {
      visited.add(next.id);
      next = next.manager_id ? byId.get(next.manager_id) : undefined;
    }
    if (next) roots.push(node);
    else manager.reports.push(node);
  }
  return roots;
}
