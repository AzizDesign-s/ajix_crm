import { describe, expect, it } from "vitest";
import {
  employeeDirectoryDetailsInput,
  employeeDirectoryDetailsSnapshot,
} from "@/features/team/workspace-employee-directory-details-model";

const employee = "f71f8051-0bc4-456b-a2b9-aa0336dcc981";

describe("employee directory details", () => {
  it("accepts normalized optional business identifiers and work contact details", () => {
    expect(
      employeeDirectoryDetailsInput.parse({
        employee,
        revision: "2",
        employee_code: " EMP-001 ",
        work_phone: "+971 50 123 4567",
      }),
    ).toEqual({ employee, revision: 2, employee_code: "EMP-001", work_phone: "+971 50 123 4567" });
    expect(employeeDirectoryDetailsInput.parse({ employee, revision: "0", work_phone: "" })).toEqual({
      employee,
      revision: 0,
      work_phone: "",
    });
  });
  it("rejects invalid data and missing edits", () => {
    for (const patch of [
      { employee_code: "x".repeat(65) },
      { work_phone: "not a phone" },
      { revision: "01", employee_code: "abc" },
      {},
    ]) {
      expect(employeeDirectoryDetailsInput.safeParse({ employee, revision: "0", ...patch }).success).toBe(false);
    }
  });
  it("validates the available details and editable field list", () => {
    expect(
      employeeDirectoryDetailsSnapshot.parse({
        details: { employee_code: "EMP-001", unknown: "ignored" },
        revision: 2,
        editable_fields: ["employee_code"],
      }),
    ).toEqual({ details: { employee_code: "EMP-001" }, revision: 2, editable_fields: ["employee_code"] });
    expect(
      employeeDirectoryDetailsSnapshot.safeParse({ details: {}, revision: 0, editable_fields: ["work_phone"] }).success,
    ).toBe(false);
  });
});
