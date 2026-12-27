import { describe, expect, it } from "vitest";
import {
  departmentAssignmentPatch,
  employeeDirectoryFilter,
  filterEmployeeDirectory,
} from "@/features/team/employee-directory-model";

const team = "e6c126b5-ab5c-4b0e-ac0c-672fbcfdf508";
const members = [
  {
    name: "Noor",
    status: "active",
    role_name: "Sales",
    job_title: "Manager",
    team_id: team,
    team_name: "Dubai",
    email: "private@example.test",
  },
  { name: "مريم", status: "deactivated", role_name: "المبيعات", job_title: null, team_id: null, team_name: null },
];

describe("visible employee directory", () => {
  it("combines normalized search with the selected team and status", () => {
    expect(
      filterEmployeeDirectory(members, employeeDirectoryFilter({ q: "  MANAGER ", team, status: "active" }), "en"),
    ).toEqual([members[0]]);
    expect(
      filterEmployeeDirectory(members, employeeDirectoryFilter({ q: "Manager", team, status: "deactivated" }), "en"),
    ).toEqual([]);
  });
  it("filters Arabic names and unassigned people without matching email", () => {
    expect(filterEmployeeDirectory(members, employeeDirectoryFilter({ q: "مريم", team: "unassigned" }), "ar")).toEqual([
      members[1],
    ]);
    expect(filterEmployeeDirectory(members, employeeDirectoryFilter({ q: "private@example.test" }), "en")).toEqual([]);
  });
  it("ignores malformed options without changing the loaded data set", () => {
    const options = employeeDirectoryFilter({ status: "pending", team: "unknown", view: "hidden" });
    expect(options).toEqual({
      query: "",
      status: "",
      team: "",
      department: "",
      branch: "",
      role: "",
      license: "",
      view: "auto",
    });
    expect(filterEmployeeDirectory(members, options, "en")).toEqual(members);
    expect(employeeDirectoryFilter({ q: "a".repeat(200), view: "cards" })).toMatchObject({
      query: "a".repeat(100),
      view: "cards",
    });
  });
});

describe("department and branch directory presentation", () => {
  it("combines already loaded department and branch assignments", () => {
    const department = "6db22d05-e66c-4c58-8981-9cc205b9f241";
    const branch = "6db22d05-e66c-4c58-8981-9cc205b9f242";
    const rows = [
      { ...members[0]!, department_id: department, branch_id: branch, department_name: "Sales", branch_name: "Dubai" },
      { ...members[1]!, department_id: null, branch_id: null },
    ];
    expect(filterEmployeeDirectory(rows, employeeDirectoryFilter({ department, branch }), "en")).toEqual([rows[0]]);
    expect(filterEmployeeDirectory(rows, employeeDirectoryFilter({ department: "unassigned" }), "en")).toEqual([
      rows[1],
    ]);
  });
});

describe("invited directory status", () => {
  it("keeps invited employees distinct from deactivated employees", () => {
    const rows = [...members, { ...members[0]!, name: "QA invited", status: "invited" }];
    const result = filterEmployeeDirectory(rows, employeeDirectoryFilter({ status: "invited" }), "en");
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe("QA invited");
  });
});

describe("department assignment editing", () => {
  it("preserves the current association unless a different department was selected", () => {
    const old = "dept-old",
      next = "dept-new";
    const options = [{ value: next }];
    expect(departmentAssignmentPatch(old, "__keep", options)).toEqual({});
    expect(departmentAssignmentPatch(old, null, options)).toEqual({});
    expect(departmentAssignmentPatch(old, next, options)).toEqual({ department_id: next });
    expect(departmentAssignmentPatch(old, "", options)).toEqual({ department_id: null });
  });
});

describe("employee role and license filters", () => {
  it("filters loaded role and license independently of status and team", () => {
    const role = "e6c126b5-ab5c-4b0e-ac0c-672fbcfdf508";
    const rows = [
      { ...members[0]!, role_id: role, license_key: "full" as const },
      { ...members[0]!, role_id: role, license_key: "lite" as const },
      { ...members[1]!, role_id: role, license_key: null },
    ];
    expect(
      filterEmployeeDirectory(rows, employeeDirectoryFilter({ role, license: "lite", status: "active" }), "en"),
    ).toEqual([rows[1]]);
    expect(filterEmployeeDirectory(rows, employeeDirectoryFilter({ role, license: "billing" }), "en")).toEqual([]);
    expect(filterEmployeeDirectory(rows, employeeDirectoryFilter({ license: "invalid", role: "bad" }), "en")).toEqual(
      rows,
    );
  });
});
