"use server";

import { z } from "zod";
import { parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

const savedViewSchema = z.object({
  entity: z.string().regex(/^[a-z_:]{2,40}$/),
  name: z.string().trim().min(1).max(80),
  query: z.record(z.string(), z.string().max(64)),
  view_type: z.enum(["list", "kanban", "report"]),
  is_shared: z.boolean().default(false),
});

export async function saveView(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const data = parseInput(savedViewSchema, input);
    const supabase = await createClient();
    unwrap(
      await supabase.from("saved_views").insert({ ...data, organization_id: ctx.organization.id, user_id: ctx.userId }),
      "saveView",
    );
    return undefined;
  }, "View saved");
}

export async function deleteView(id: string) {
  return runAction(async () => {
    const supabase = await createClient();
    unwrap(await supabase.from("saved_views").delete().eq("id", z.string().uuid().parse(id)));
    return undefined;
  });
}
