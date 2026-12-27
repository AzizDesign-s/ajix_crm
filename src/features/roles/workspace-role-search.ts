type SearchableRole = { name: string; description: string | null };

export function filterWorkspaceRoles<T extends SearchableRole>(roles: readonly T[], raw: string): T[] {
  const query = raw.trim().slice(0, 100).normalize("NFKC").toLowerCase();
  if (!query) return [...roles];
  return roles.filter(({ name, description }) =>
    [name, description ?? ""].some((value) => value.normalize("NFKC").toLowerCase().includes(query)),
  );
}
