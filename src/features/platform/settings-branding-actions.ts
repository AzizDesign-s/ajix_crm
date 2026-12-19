"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAction } from "@/lib/auth/platform";
import { ActionError, runAction, unwrap } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";
import { preparePlatformLogo } from "./settings-branding-image";
import { normalizeBrandColor } from "./settings-branding-model";

export async function savePlatformBranding(data: FormData) {
  return runAction(async () => {
    await requirePlatformAction("settings.manage");
    const mode = z.enum(["keep", "replace", "remove"]).parse(data.get("logoMode"));
    const rawPrimary = data.get("primary"),
      rawAccent = data.get("accent");
    const primary = normalizeBrandColor(rawPrimary),
      accent = normalizeBrandColor(rawAccent);
    if ((rawPrimary && !primary) || (rawAccent && !accent))
      throw new ActionError("Enter a six-digit hex color.", "branding_color");
    let image: string | null = null;
    if (mode === "replace") {
      const file = data.get("logo");
      if (!(file instanceof File)) throw new ActionError("Choose a logo image.", "branding_logo");
      try {
        image = await preparePlatformLogo(file);
      } catch {
        throw new ActionError(
          "Use a valid non-animated PNG, JPEG, or WebP up to 1 MB and 2048 pixels per side.",
          "branding_logo",
        );
      }
    }
    const db = await createClient();
    unwrap(
      await db.rpc("set_platform_branding", {
        p_primary: primary,
        p_accent: accent,
        p_logo_mode: mode,
        p_logo_webp: image,
      }),
      "savePlatformBranding",
    );
    revalidatePath("/[locale]/admin", "layout");
    return undefined;
  });
}
