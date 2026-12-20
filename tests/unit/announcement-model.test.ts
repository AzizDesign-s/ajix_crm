import { describe, expect, it } from "vitest";
import { announcementPublicationTiming, announcementStatus } from "@/features/platform/announcement-model";

const starts_at = "2026-12-18T09:00:00Z",
  ends_at = "2026-12-18T10:00:00Z";
const at = (time: string) => Date.parse("2026-12-18T" + time + "Z");
describe("announcement visibility scheduling", () => {
  it("keeps unpublished notices as drafts regardless of schedule", () => {
    expect(announcementStatus({ is_published: false, starts_at, ends_at }, at("11:00:00"))).toBe("draft");
  });
  it("uses the same inclusive start and exclusive end as workspace visibility", () => {
    const notice = { is_published: true, starts_at, ends_at };
    expect(announcementStatus(notice, at("08:59:59"))).toBe("scheduled");
    expect(announcementStatus(notice, at("09:00:00"))).toBe("live");
    expect(announcementStatus(notice, at("10:00:00"))).toBe("ended");
  });
  it("distinguishes schedule, immediate publication, and a closed window", () => {
    const notice = { starts_at, ends_at };
    expect(announcementPublicationTiming(notice, at("08:59:59"))).toBe("later");
    expect(announcementPublicationTiming(notice, at("09:00:00"))).toBe("now");
    expect(announcementPublicationTiming(notice, at("10:00:00"))).toBeNull();
  });
  it("keeps notices without an end date live", () => {
    expect(announcementStatus({ is_published: true, starts_at, ends_at: null }, at("23:00:00"))).toBe("live");
  });
});
