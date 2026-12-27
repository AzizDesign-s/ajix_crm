import { expect, it, vi } from "vitest";
import {
  absoluteRecordRowLink,
  copyRecordRowLink,
  recordRowDetailPath,
} from "@/components/data-table/record-row-menu-model";

const id = "00000000-0000-4000-8000-000000000001";
const route = "/app/leads/" + id;

it("allows only the current visible row UUID on existing workspace detail paths", () => {
  expect(recordRowDetailPath(id, route, "en")).toBe("/en" + route);
  expect(recordRowDetailPath(id, route, "ar")).toBe("/ar" + route);
  for (const href of [
    route + "?source=private",
    route + "#extra",
    "/admin/leads/" + id,
    "/app/reports/" + id,
    "/app/leads/00000000-0000-4000-8000-000000000002",
    "https://example.test" + route,
    "//example.test" + route,
  ])
    expect(recordRowDetailPath(id, href, "en")).toBeNull();
  expect(recordRowDetailPath("invalid-id", route, "en")).toBeNull();
  expect(recordRowDetailPath(id, route, "xyz")).toBeNull();
});

it("copies only the validated localized same-origin route and waits for actual success", async () => {
  let finish!: () => void;
  const write = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const path = "/ar" + route;
  const operation = copyRecordRowLink("https://crm.example.test", path, write);
  expect(write).toHaveBeenCalledWith("https://crm.example.test" + path);
  finish();
  expect(await operation).toBe(true);
  expect(
    await copyRecordRowLink("https://crm.example.test", path, async () => {
      throw new Error("blocked");
    }),
  ).toBe(false);
  expect(await copyRecordRowLink("https://crm.example.test", path)).toBe(false);
  expect(absoluteRecordRowLink("https://example.test/path", path)).toBeNull();
  expect(absoluteRecordRowLink("https://example.test", "//another.test" + path)).toBeNull();
  expect(absoluteRecordRowLink("https://example.test", path + "/more")).toBeNull();
});
