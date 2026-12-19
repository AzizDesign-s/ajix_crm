import { describe, expect, it } from "vitest";
import {
  filterSettingsWorkspace,
  settingsWorkspaceCopy,
  type SettingsWorkspaceLink,
} from "@/features/platform/settings-workspace-model";

const links: SettingsWorkspaceLink[] = [
  { key: "profile", label: "My Profile", href: "/admin/settings?tab=profile", keywords: "photo avatar" },
  { key: "appearance", label: "Appearance", href: "/admin/settings?tab=appearance", keywords: "dark mode" },
];

describe("Settings workspace search", () => {
  it("finds only the provided permission-filtered links by label and keywords", () => {
    expect(filterSettingsWorkspace(links, " profile avatar ")).toEqual([links[0]]);
    expect(filterSettingsWorkspace(links, "roles")).toEqual([]);
    expect(filterSettingsWorkspace(links, "")).toEqual([]);
  });

  it("matches Arabic search regardless of diacritics", () => {
    const profile: SettingsWorkspaceLink = {
      key: "profile",
      label: "My Profile",
      href: "/admin/settings?tab=profile",
      keywords: settingsWorkspaceCopy("ar").keywords.profile,
    };
    expect(filterSettingsWorkspace([profile], "الصُّورة")).toEqual([profile]);
  });
});
