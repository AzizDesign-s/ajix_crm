import { beforeEach, describe, expect, it, vi } from "vitest";

const org = "7b170000-0000-4000-8000-0000000000a1";
const id = "7b170000-0000-4000-8000-0000000000b1";
const mocks = vi.hoisted(() => ({ getWorkspace: vi.fn(), resolveWorkspace: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/auth/workspace", () => ({
  getWorkspace: mocks.getWorkspace,
  resolveWorkspace: mocks.resolveWorkspace,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));

import { saveBranchPipeline } from "@/features/branches/branch-pipeline-action";
import { startingPipeline } from "@/features/branches/branch-pipelines";
import { changeCampaignLifecycle } from "@/features/marketing/campaign-lifecycle-action";
import { campaignEvent, campaignOptions } from "@/features/marketing/campaign-lifecycle-model";
import { loadWorkspaceBookmarks } from "@/features/shell/actions";
import { mutedCategories } from "@/features/shell/notification-choices-model";
import { workspaceNotificationCategory } from "@/features/shell/workspace-notification-model";
import type { WorkspaceContext } from "@/lib/permissions";

const ctx = (permissions: Record<string, string>) =>
  ({
    organization: { id: org },
    accessLevel: "write",
    role: { is_superuser: false },
    modules: ["marketing", "pipelines", "team"],
    permissions,
    fieldPermissions: [],
  }) as unknown as WorkspaceContext;

describe("build batch seventeen", () => {
  beforeEach(() => vi.clearAllMocks());

  it("offers only usable campaigns and names history events", () => {
    const rows = [
      { id: "a", name: "Live", archived: false },
      { id: "b", name: "Old", archived: true },
    ];
    expect(campaignOptions(rows)).toEqual([{ value: "a", label: "Live" }]);
    expect(campaignOptions(rows, "Archived")[1]).toEqual({ value: "b", label: "Old (Archived)" });
    expect(campaignEvent("campaigns.update", ["owner_id"])).toBe("ownerChanged");
    expect(campaignEvent("campaigns.update", ["name", "owner_id"])).toBe("updated");
    expect(campaignEvent("campaign.archived", [])).toBe("archived");
    expect(campaignEvent("unknown", [])).toBe("other");
  });

  it("starts from the requested, branch, then default pipeline", () => {
    const rows = [
      { id: "one", is_default: false },
      { id: "two", is_default: true },
      { id: "three", is_default: false },
    ];
    expect(startingPipeline(rows, "one", "three")?.id).toBe("one");
    expect(startingPipeline(rows, "gone", "three")?.id).toBe("three");
    expect(startingPipeline(rows, undefined, "archived")?.id).toBe("two");
    expect(startingPipeline(rows, undefined, null)?.id).toBe("two");
    expect(startingPipeline([], undefined, null)).toBeUndefined();
  });

  it("refuses campaign and branch changes without permission", async () => {
    mocks.getWorkspace.mockResolvedValue(ctx({}));
    expect((await changeCampaignLifecycle({ campaign: id, action: "delete" })).ok).toBe(false);
    expect((await saveBranchPipeline({ branch: id, pipeline: null })).ok).toBe(false);
    expect((await changeCampaignLifecycle({ campaign: id, action: "owner" })).ok).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("reports a campaign that is still in use", async () => {
    mocks.getWorkspace.mockResolvedValue(ctx({ "marketing.manage": "all" }));
    mocks.rpc.mockResolvedValue({ data: "in_use", error: null });
    expect(await changeCampaignLifecycle({ campaign: id, action: "delete" })).toMatchObject({
      ok: false,
      error: "deleteInUse",
    });
    expect(await changeCampaignLifecycle({ campaign: id, action: "archive" })).toMatchObject({
      ok: false,
      error: "archiveInUse",
    });
    mocks.rpc.mockResolvedValue({ data: "saved", error: null });
    expect((await changeCampaignLifecycle({ campaign: id, action: "restore" })).ok).toBe(true);
  });

  it("keeps recent records when suggestions are unavailable", async () => {
    mocks.resolveWorkspace.mockResolvedValue({ ok: true, ctx: ctx({}) });
    mocks.rpc.mockImplementation(async (name: string) =>
      name === "workspace_record_bookmarks"
        ? { data: { recent: [], favorites: [] }, error: null }
        : { data: null, error: { code: "PGRST202" } },
    );
    expect(await loadWorkspaceBookmarks()).toMatchObject({ workspaceId: org, suggested: [] });
  });

  it("treats announcements as an optional inbox category but not subscription warnings", () => {
    expect(workspaceNotificationCategory("announcement.published")).toBe("announcements");
    expect(mutedCategories.safeParse(["announcements"]).success).toBe(true);
    expect(mutedCategories.safeParse(["subscription"]).success).toBe(false);
  });
});
