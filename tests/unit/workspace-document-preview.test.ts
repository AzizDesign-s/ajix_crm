import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/documents/[id]/preview/route";
import {
  documentPreviewMaxBytes,
  workspaceDocumentPreviewType,
} from "@/features/records/workspace-document-preview-model";

const { resolveWorkspace, createClient } = vi.hoisted(() => ({ resolveWorkspace: vi.fn(), createClient: vi.fn() }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
const id = "78fb8f23-5964-4128-b07b-d0f13efa286c";
const org = "bedcce3a-72e4-4e35-8fcb-6adf8a964ff3";
const head = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const storageRoute = () =>
  GET(new Request("https://localhost/api/documents/" + id + "/preview"), { params: Promise.resolve({ id }) });
const response = (bytes: Uint8Array) => ({
  data: new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(bytes);
      ctrl.close();
    },
  }),
  error: null,
});
const fixture = () => {
  const method = {
    eq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: { storage_path: "secret/internal/raster.png", mime_type: "image/png", size_bytes: 8, lead_id: id },
    }),
  };
  const download = vi.fn().mockReturnValue({ asStream: vi.fn().mockResolvedValue(response(head)) });
  createClient.mockResolvedValue({ from: vi.fn(() => method), storage: { from: vi.fn(() => ({ download })) } });
  return { method, download };
};

beforeEach(() => {
  vi.resetAllMocks();
  resolveWorkspace.mockResolvedValue({
    ok: true,
    ctx: {
      organization: { id: org },
      modules: ["leads"],
      permissions: { "leads.read": "own" },
      role: { is_superuser: false },
      accessLevel: "read",
    },
  });
});

describe("private workspace raster previews", () => {
  it("rechecks the selected workspace and attachment, returns only bytes and hardened content headers", async () => {
    const { method, download } = fixture();
    const res = await storageRoute();
    expect(method.eq.mock.calls).toEqual([
      ["organization_id", org],
      ["id", id],
    ]);
    expect(method.is).toHaveBeenCalledWith("deleted_at", null);
    expect(method.or).toHaveBeenCalledWith("lead_id.not.is.null");
    expect(download).toHaveBeenCalledWith(
      "secret/internal/raster.png",
      {},
      expect.objectContaining({ cache: "no-store" }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-disposition")).toBe("inline");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(head);
  });
  it("does not read a missing or inaccessible row, and rejects untrusted types, non-image bytes and broken size", async () => {
    const { method, download } = fixture();
    method.maybeSingle.mockResolvedValueOnce({ data: null });
    expect((await storageRoute()).status).toBe(404);
    method.maybeSingle.mockResolvedValueOnce({ data: { lead_id: id, mime_type: "application/pdf", size_bytes: 8 } });
    expect((await storageRoute()).status).toBe(404);
    expect(download).not.toHaveBeenCalled();
    for (const bytes of [new Uint8Array(8), new Uint8Array(9), new Uint8Array(7)]) {
      download.mockReturnValueOnce({ asStream: vi.fn().mockResolvedValue(response(bytes)) });
      expect((await storageRoute()).status).toBe(404);
    }
    expect(workspaceDocumentPreviewType("image/svg+xml", 100)).toBeNull();
    expect(workspaceDocumentPreviewType("image/jpeg", documentPreviewMaxBytes + 1)).toBeNull();
    resolveWorkspace.mockResolvedValueOnce({ ok: false });
    const blocked = await storageRoute();
    expect(blocked.status).toBe(404);
    expect(blocked.headers.get("cache-control")).toBe("private, no-store");
  });
});
