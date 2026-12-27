import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, getClaims, getUser, signOut } = vi.hoisted(() => ({
  createClient: vi.fn(),
  getClaims: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
import { signOutOtherSessions } from "@/features/profile/sign-out-other-sessions";

const id = "b7d17c67-12f5-4ae0-975a-907ae12ac074";
const session = "efcf826e-00b6-4af2-9c58-c1c1c86d345f";
const claims = { sub: id, session_id: session, aal: "aal2" };
beforeEach(() => {
  vi.resetAllMocks();
  createClient.mockResolvedValue({ auth: { getClaims, getUser, signOut } });
  getClaims.mockResolvedValue({ data: { claims }, error: null });
  getUser.mockResolvedValue({ data: { user: { id } }, error: null });
  signOut.mockResolvedValue({ error: null });
});

describe("self-only sign out other sessions", () => {
  it("rejects missing acknowledgement and caller-supplied scope or target", async () => {
    expect(await signOutOtherSessions(false)).toMatchObject({ ok: false, code: "confirmation_required" });
    expect(await signOutOtherSessions({ confirmed: true, scope: "global", userId: id })).toMatchObject({ ok: false });
    expect(createClient).not.toHaveBeenCalled();
  });
  it("rejects invalid, unverified or mismatched current identity before any logout", async () => {
    getClaims.mockResolvedValueOnce({ data: { claims: { ...claims, aal: "aal1" } }, error: null });
    expect(await signOutOtherSessions(true)).toMatchObject({ ok: false, code: "mfa_required" });
    getClaims.mockResolvedValueOnce({ data: null, error: new Error("missing") });
    expect(await signOutOtherSessions(true)).toMatchObject({ ok: false, code: "mfa_required" });
    getUser.mockResolvedValueOnce({ data: { user: { id: session } }, error: null });
    expect(await signOutOtherSessions(true)).toMatchObject({ ok: false, code: "mfa_required" });
    expect(signOut).not.toHaveBeenCalled();
  });
  it("requests only the supported others scope and confirms the same current session", async () => {
    expect(await signOutOtherSessions(true)).toMatchObject({ ok: true, message: "requested" });
    expect(signOut).toHaveBeenCalledExactlyOnceWith({ scope: "others" });
    expect(getClaims).toHaveBeenCalledTimes(2);
    expect(getUser).toHaveBeenCalledTimes(2);
  });
  it("does not report success on an SDK failure or when the current session changes", async () => {
    signOut.mockResolvedValueOnce({ error: new Error("failed") });
    expect(await signOutOtherSessions(true)).toMatchObject({ ok: false, code: "signout_failed" });
    getClaims
      .mockResolvedValueOnce({ data: { claims }, error: null })
      .mockResolvedValueOnce({ data: { claims: { ...claims, session_id: id } }, error: null });
    expect(await signOutOtherSessions(true)).toMatchObject({ ok: false, code: "session_unverified" });
  });
});
