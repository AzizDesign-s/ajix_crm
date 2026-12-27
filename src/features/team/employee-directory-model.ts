export type EmployeeDirectoryFilter = {
  query: string;
  status: string;
  team: string;
  department: string;
  branch: string;
  role: string;
  license: "" | "full" | "lite" | "billing";
  view: "auto" | "cards" | "table";
};

type EmployeeDirectoryRow = {
  name: string;
  role_name: string;
  role_id?: string;
  license_key?: "full" | "lite" | "billing" | null;
  team_id: string | null;
  team_name: string | null;
  department_id?: string | null;
  branch_id?: string | null;
  department_name?: string | null;
  branch_name?: string | null;
  job_title: string | null;
  status: string;
};

export function employeeDirectoryFilter(raw: Record<string, string | undefined>): EmployeeDirectoryFilter {
  return {
    query: (raw.q ?? "").trim().slice(0, 100),
    status: raw.status === "active" || raw.status === "deactivated" || raw.status === "invited" ? raw.status : "",
    team: raw.team === "unassigned" || /^[0-9a-f-]{36}$/i.test(raw.team ?? "") ? raw.team! : "",
    department: raw.department === "unassigned" || /^[0-9a-f-]{36}$/i.test(raw.department ?? "") ? raw.department! : "",
    branch: raw.branch === "unassigned" || /^[0-9a-f-]{36}$/i.test(raw.branch ?? "") ? raw.branch! : "",
    role: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw.role ?? "") ? raw.role! : "",
    license: raw.license === "full" || raw.license === "lite" || raw.license === "billing" ? raw.license : "",
    view: raw.view === "cards" || raw.view === "table" ? raw.view : "auto",
  };
}

export function filterEmployeeDirectory<T extends EmployeeDirectoryRow>(
  rows: T[],
  filter: EmployeeDirectoryFilter,
  locale: string,
): T[] {
  const needle = filter.query.toLocaleLowerCase(locale);
  return rows.filter(
    (row) =>
      (!filter.status || row.status === filter.status) &&
      (!filter.role || row.role_id === filter.role) &&
      (!filter.license || row.license_key === filter.license) &&
      (!filter.team || row.team_id === (filter.team === "unassigned" ? null : filter.team)) &&
      (!filter.department || row.department_id === (filter.department === "unassigned" ? null : filter.department)) &&
      (!filter.branch || row.branch_id === (filter.branch === "unassigned" ? null : filter.branch)) &&
      (!needle ||
        [row.name, row.role_name, row.team_name, row.job_title, row.department_name, row.branch_name].some((value) =>
          value?.toLocaleLowerCase(locale).includes(needle),
        )),
  );
}

/** Omit the field unless the editor explicitly requests a different eligible department. */
export function departmentAssignmentPatch(
  current: string | null | undefined,
  selected: FormDataEntryValue | null,
  eligible: readonly { value: string }[] | undefined,
): { department_id?: string | null } {
  if (current === undefined || !eligible || typeof selected !== "string" || selected === "__keep") return {};
  const next = selected || null;
  if (next === current || (next !== null && !eligible.some((option) => option.value === next))) return {};
  return { department_id: next };
}
