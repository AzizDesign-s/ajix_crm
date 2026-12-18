"use server";

import { z } from "zod";
import { ActionError, runAction, unwrap } from "@/lib/actions";
import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";

export async function setPackageAvailability(id: string, available: boolean) {
  return runAction(async () => {
    await requirePlatformAction("packages.manage");
    const db = await createClient();
    unwrap(
      await db
        .from("packages")
        .update({ is_available: z.boolean().parse(available) })
        .eq("id", z.uuid().parse(id))
        .select("id")
        .single(),
      "setPackageAvailability",
    );
    return null;
  });
}

export async function deleteUnusedPackage(id: string) {
  return runAction(async () => {
    await requirePlatformAction("packages.manage");
    const db = await createClient();
    const res = await db.rpc("delete_unused_package", { p_package_id: z.uuid().parse(id) });
    if (res.error?.code === "P0001") {
      throw new ActionError("Only unused, never-published packages can be deleted.", "package_in_use");
    }
    unwrap(res, "deleteUnusedPackage");
    return null;
  });
}
