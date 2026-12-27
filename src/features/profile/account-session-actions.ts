"use server";

import { z } from "zod";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";

/** Ends one of the caller's own other sessions. The database checks ownership and two-factor state. */
export async function endAccountSession(input: unknown) {
  return runAction(async () => {
    const { session } = parseInput(z.object({ session: z.uuid() }), input);
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (!data?.claims) throw new ActionError("Sign in to continue.", "unauthenticated");
    const ended = unwrap(await supabase.rpc("end_my_account_session", { p_session: session }), "endAccountSession");
    if (ended !== true) throw new ActionError("This session has already ended.", "conflict");
    return undefined;
  });
}
