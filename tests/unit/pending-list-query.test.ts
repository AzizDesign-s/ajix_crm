import { afterEach, describe, expect, it } from "vitest";
import { pendingListQuery, rememberListQuery, settleListQuery } from "@/components/data-table/pending-list-query";

afterEach(settleListQuery);
describe("pending list query", () => {
  it("builds a second choice on the first one until the address changes", () => {
    expect(pendingListQuery("/a", "x=1", 0)).toBe("x=1");
    rememberListQuery("/a", "x=1", "x=1&y=2", 0);
    expect(pendingListQuery("/a", "x=1", 500)).toBe("x=1&y=2");
    settleListQuery();
    expect(pendingListQuery("/a", "x=1", 600)).toBe("x=1");
  });
  it("ignores another list, another address and an old choice", () => {
    rememberListQuery("/a", "x=1", "x=2", 0);
    expect(pendingListQuery("/b", "x=1", 1)).toBe("x=1");
    expect(pendingListQuery("/a", "x=9", 1)).toBe("x=9");
    expect(pendingListQuery("/a", "x=1", 10_000)).toBe("x=1");
  });
});
