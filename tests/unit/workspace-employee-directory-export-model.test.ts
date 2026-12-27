import { readEmployeeExportConfirmation } from "@/features/team/workspace-employee-directory-export-model";
import { expect, test } from "vitest";
import {
  employeeDirectoryCsv,
  employeeDirectoryExportRows,
} from "@/features/team/workspace-employee-directory-export-model";
const labels = {
  name: "Name",
  job_title: "Job title",
  role: "Role",
  team: "Team",
  license: "License",
  status: "Status",
};
const row = { name: "=SUM(1,1)", job_title: null, role: "Sales", team: "A", license: "full", status: "active" };
test("exports only explicit business directory fields and safely handles spreadsheet formula prefixes", () => {
  const csv = employeeDirectoryCsv([row], labels, (type, key) => type + ":" + key);
  expect(csv).toContain("Name,Job title,Role,Team,License,Status");
  expect(csv).toContain("'=SUM(1,1)");
  expect(csv).toContain("license:full,status:active");
  expect(employeeDirectoryCsv([{ ...row, email: "not-exported@example.test" }], labels, (_, k) => k)).toBeNull();
  expect(employeeDirectoryExportRows.safeParse([]).success).toBe(true);
});

test("requires a small, explicit, valid JSON confirmation", async () => {
  const make = (body: string) =>
    new Request("http://localhost/api/team/export", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
  expect(await readEmployeeExportConfirmation(make(JSON.stringify({ confirmed: true, locale: "en" })))).toEqual({
    confirmed: true,
    locale: "en",
  });
  expect(await readEmployeeExportConfirmation(make(JSON.stringify({ confirmed: false, locale: "en" })))).toBeNull();
  expect(
    await readEmployeeExportConfirmation(
      make(JSON.stringify({ confirmed: true, locale: "en", extra: "x".repeat(2000) })),
    ),
  ).toBeNull();
  expect(await readEmployeeExportConfirmation(make("not JSON"))).toBeNull();
});
