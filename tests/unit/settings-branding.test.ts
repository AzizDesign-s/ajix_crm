import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLATFORM_BRANDING,
  contrastRatio,
  normalizeBrandColor,
  platformBrandScope,
  platformLogoUrl,
} from "@/features/platform/settings-branding-model";
import { preparePlatformLogo } from "@/features/platform/settings-branding-image";

describe("platform branding", () => {
  it("does not override approved defaults with missing or injected CSS", () => {
    expect(platformBrandScope(DEFAULT_PLATFORM_BRANDING).style).toEqual({});
    expect(normalizeBrandColor("#fff;background:red")).toBeNull();
    expect(normalizeBrandColor("#AABBCC")).toBe("#aabbcc");
  });
  it("keeps user colors legible in light and dark platform chrome", () => {
    const style = platformBrandScope({ primary: "#ffffff", accent: "#000000" }).style as Record<string, string>;
    for (const token of ["primary", "accent"]) {
      const light = style["--platform-" + token + "-light"],
        dark = style["--platform-" + token + "-dark"];
      if (!light || !dark) throw new Error("Custom color was not applied");
      expect(contrastRatio(light, "#dce9ff")).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(dark, "#172e55")).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("re-encodes valid images and rejects malformed or active content", async () => {
    const bytes = Uint8Array.from(
      await sharp({
        create: { width: 320, height: 160, channels: 4, background: "#2451bb" },
      })
        .png()
        .toBuffer(),
    );
    const safe = await preparePlatformLogo(new File([bytes], "tiny.png", { type: "image/png" }));
    expect((await sharp(Buffer.from(safe, "base64")).metadata()).width).toBe(256);
    expect(platformLogoUrl(safe)).toMatch(/^data:image\/webp;base64,/);
    await expect(preparePlatformLogo(new File(["<svg/>"], "fake.png", { type: "image/png" }))).rejects.toBeTruthy();
    await expect(preparePlatformLogo(new File([bytes], "spoof.webp", { type: "image/webp" }))).rejects.toBeTruthy();
    await expect(preparePlatformLogo(new File(["<svg/>"], "fake.svg", { type: "image/svg+xml" }))).rejects.toBeTruthy();
    expect(platformLogoUrl("javascript:alert(1)")).toBeNull();
  });
});
