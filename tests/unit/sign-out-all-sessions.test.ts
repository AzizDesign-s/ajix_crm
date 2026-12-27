import { beforeEach, expect, test, vi } from "vitest";
const { createClient, getClaims, getUser, signOut, getSession } = vi.hoisted(() => ({
  createClient: vi.fn(),
  getClaims: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
import { signOutAllSessions } from "@/features/profile/sign-out-all-sessions";
const id = "b7d17c67-12f5-4ae0-975a-907ae12ac074";
const session = "efcf826e-00b6-4af2-9c58-c1c1c86d345f";
beforeEach(() => {
  vi.resetAllMocks();
  createClient.mockResolvedValue({ auth: { getClaims, getUser, signOut, getSession } });
  getClaims.mockResolvedValue({ data: { claims: { sub: id, session_id: session, aal: "aal1" } }, error: null });
  getUser.mockResolvedValue({ data: { user: { id } }, error: null });
  signOut.mockResolvedValue({ error: null });
  getSession.mockResolvedValue({ data: { session: null }, error: null });
});
test("requires explicit confirmation and never accepts another account or scope", async () => {
  expect(await signOutAllSessions(false)).toMatchObject({ ok: false, code: "confirmation_required" });
  expect(await signOutAllSessions({ confirm: true, scope: "others", user: id })).toMatchObject({ ok: false });
  expect(createClient).not.toHaveBeenCalled();
});
test("checks matching signed-in identity before requesting global sign-out", async () => {
  getUser.mockResolvedValueOnce({ data: { user: { id: session } }, error: null });
  expect(await signOutAllSessions(true)).toMatchObject({ ok: false, code: "unauthenticated" });
  expect(signOut).not.toHaveBeenCalled();
  expect(await signOutAllSessions(true)).toMatchObject({ ok: true, message: "requested" });
  expect(signOut).toHaveBeenCalledExactlyOnceWith({ scope: "global" });
});
test("rejects provider failure and does not claim a session cleared if still present", async () => {
  signOut.mockResolvedValueOnce({ error: new Error("failed") });
  expect(await signOutAllSessions(true)).toMatchObject({ ok: false, code: "signout_failed" });
  expect(getSession).not.toHaveBeenCalled();
  getSession.mockResolvedValueOnce({ data: { session: { user: { id } } }, error: null });
  expect(await signOutAllSessions(true)).toMatchObject({ ok: false, code: "session_unverified" });
});
