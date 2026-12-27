import { beforeEach, expect, it, vi } from "vitest";
import {
  loadDirectSubmissionStatus,
  loadQuotationSubmissionStatus,
  recoverQuotationSubmission,
} from "@/features/communication/submission-status-actions";

const m = vi.hoisted(() => ({ rpc: vi.fn(), revalidate: vi.fn(), workspace: vi.fn(), canWrite: vi.fn() }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
vi.mock("@/lib/auth/workspace", () => ({ getWorkspace: m.workspace }));
vi.mock("@/lib/permissions", () => ({ canWrite: m.canWrite }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc }) }));
const workspaceId = "60000000-0000-4000-8000-000000000011";
const otherId = "60000000-0000-4000-8000-000000000012";
const quoteId = "60000000-0000-4000-8000-000000000013";
const versionId = "60000000-0000-4000-8000-000000000014";
const attemptId = "60000000-0000-4000-8000-000000000015";
const query = { workspaceId, quoteId, versionId, to: " QA@EXAMPLE.INVALID ", manual: false };
const row = { attemptId, state: "unknown", kind: "contact", createdAt: "2026-12-23T08:35:00Z", resolvedAt: null };
beforeEach(() => {
  vi.resetAllMocks();
  m.workspace.mockResolvedValue({ organization: { id: workspaceId } });
  m.canWrite.mockReturnValue(true);
  m.rpc.mockResolvedValue({ data: [row], error: null });
});

it("returns strict own-status metadata through read-only RPC without accepting raw extra fields", async () => {
  expect(await loadDirectSubmissionStatus(workspaceId)).toEqual({ ok: true, rows: [row] });
  expect(m.rpc).toHaveBeenCalledWith("workspace_email_submission_status", { p_org: workspaceId });
  m.rpc.mockResolvedValueOnce({ data: [{ ...row, subject: "sensitive" }], error: null });
  expect(await loadDirectSubmissionStatus(workspaceId)).toEqual({ ok: false, error: "unavailable" });
  expect(m.revalidate).not.toHaveBeenCalled();
});
it("rejects mismatched workspace, revoked UI permission, or invalid recipient before any RPC", async () => {
  expect(await loadDirectSubmissionStatus(otherId)).toMatchObject({ ok: false });
  expect(await loadQuotationSubmissionStatus({ ...query, to: "not-email" })).toMatchObject({ ok: false });
  m.canWrite.mockReturnValue(false);
  expect(await loadQuotationSubmissionStatus(query)).toMatchObject({ ok: false });
  expect(m.rpc).not.toHaveBeenCalled();
});
it("checks current exact quote recipient and version, preserving null denied vs empty authorized status", async () => {
  expect(await loadQuotationSubmissionStatus(query)).toEqual({ ok: true, rows: [row] });
  expect(m.rpc).toHaveBeenCalledWith("workspace_quotation_submission_status", {
    p_org: workspaceId,
    p_quote: quoteId,
    p_version: versionId,
    p_to: "qa@example.invalid",
    p_manual: false,
  });
  m.rpc.mockResolvedValueOnce({ data: [], error: null });
  expect(await loadQuotationSubmissionStatus(query)).toEqual({ ok: true, rows: [] });
  m.rpc.mockResolvedValueOnce({ data: null, error: null });
  expect(await loadQuotationSubmissionStatus(query)).toEqual({ ok: false, error: "unavailable" });
});
it("recovers only by existing current-actor tracking RPC and refreshes only successful record", async () => {
  m.rpc.mockResolvedValueOnce({ data: false, error: null });
  expect(await recoverQuotationSubmission({ ...query, attemptId })).toEqual({
    ok: false,
    error: "recoveryUnavailable",
  });
  expect(m.revalidate).not.toHaveBeenCalled();
  m.rpc.mockResolvedValueOnce({ data: true, error: null });
  expect(await recoverQuotationSubmission({ ...query, attemptId })).toEqual({ ok: true });
  expect(m.rpc.mock.calls.map(([name]) => name)).toEqual([
    "workspace_quotation_email_track",
    "workspace_quotation_email_track",
  ]);
  expect(m.rpc).toHaveBeenCalledWith("workspace_quotation_email_track", {
    p_org: workspaceId,
    p_quote: quoteId,
    p_version: versionId,
    p_to: "qa@example.invalid",
    p_manual: false,
    p_attempt: attemptId,
  });
  expect(m.revalidate).toHaveBeenCalledExactlyOnceWith(`/[locale]/app/quotations/${quoteId}`, "page");
});
