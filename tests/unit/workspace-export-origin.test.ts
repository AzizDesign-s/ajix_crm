import { expect, it } from "vitest";
import { workspaceExportSameOrigin } from "@/lib/security/workspace-export-origin";

it("keeps strict same origin and requires exact configured loopback host when the server normalizes its URL", () => {
  const app = "http://127.0.0.1:3188";
  const req = (origin: string, host: string, url = "http://localhost:3188/api/export/deals") =>
    new Request(url, { method: "POST", headers: { origin, host } });
  expect(workspaceExportSameOrigin(req(app, "127.0.0.1:3188"), app)).toBe(true);
  expect(workspaceExportSameOrigin(req(app, "localhost:3188"), app)).toBe(false);
  expect(workspaceExportSameOrigin(req("null", "127.0.0.1:3188"), app)).toBe(false);
  expect(workspaceExportSameOrigin(req("https://foreign.example", "127.0.0.1:3188"), app)).toBe(false);
  expect(workspaceExportSameOrigin(req(app, "127.0.0.1:3188", "http://localhost:3199/api/export/deals"), app)).toBe(
    false,
  );
  expect(
    workspaceExportSameOrigin(
      req("https://crm.example", "crm.example", "https://crm.example/api/export/deals"),
      "https://crm.example",
    ),
  ).toBe(true);
  expect(
    workspaceExportSameOrigin(
      req("https://crm.example", "crm.example", "https://other.example/api/export/deals"),
      "https://crm.example",
    ),
  ).toBe(false);
});
