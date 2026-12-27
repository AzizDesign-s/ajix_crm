import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  prepareSupportUpload,
  readBoundedSupportBody,
  supportUploadLimit,
} from "@/features/support/ticket-document-ingress-model";
const m = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), remove: vi.fn(), from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: m.from } }) }));
import { cleanupExpiredSupportDocuments, putPrivateSupportDocument } from "@/features/support/ticket-document-ingress";
const organization = "ebac49e3-ae8d-4346-9ac6-6f3d3ebbe51f",
  ticket = "9c48e6f1-5f32-4f10-8228-11bfe0336fad",
  id = "16ca35ee-8308-4b61-9292-1fe27d6ad3c7",
  path = [organization, ticket, id].join("/");
const scope = { organization, ticket, platform: false, visibility: "public" } as const;
const bytes = new TextEncoder().encode("%PDF-1.7\n%mock");
beforeEach(() => {
  vi.resetAllMocks();
  m.from.mockReturnValue({ upload: m.upload, remove: m.remove });
  m.upload.mockResolvedValue({ data: { path }, error: null });
  m.remove.mockResolvedValue({ data: [{ name: path }], error: null });
});
const start = () => m.rpc.mockResolvedValueOnce({ data: { result: "reserved", id }, error: null });
describe("bounded support upload", () => {
  it("rejects incorrect format and oversized streams before Storage", async () => {
    expect(prepareSupportUpload("../bad.pdf", "application/pdf", bytes)).toBeNull();
    expect(prepareSupportUpload("fake.png", "image/png", new Uint8Array([137, 80, 78, 71, 0, 0, 0, 0]))).toBeNull();
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array(supportUploadLimit + 1));
        c.close();
      },
    });
    expect(await readBoundedSupportBody(stream)).toBeNull();
    expect(await putPrivateSupportDocument(scope, "fake.png", "image/png", bytes)).toBe("invalid");
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.upload).not.toHaveBeenCalled();
  });
  it("uploads only the reserved key, non-upsert, then finalizes", async () => {
    start().mockResolvedValueOnce({ data: "committed", error: null });
    expect(await putPrivateSupportDocument(scope, "Fake.pdf", "application/pdf", bytes)).toBe("committed");
    expect(m.from).toHaveBeenCalledWith("support-documents");
    expect(m.upload).toHaveBeenCalledWith(path, bytes, {
      contentType: "application/pdf",
      upsert: false,
      cacheControl: "0",
    });
    expect(m.rpc).toHaveBeenNthCalledWith(2, "finalize_support_document_upload", { p_upload: id });
    expect(m.remove).not.toHaveBeenCalled();
  });
  it("removes only after confirmed release; leaves uncertain writes to the worker", async () => {
    start()
      .mockResolvedValueOnce({ data: "unverified", error: null })
      .mockResolvedValueOnce({ data: "released", error: null });
    expect(await putPrivateSupportDocument(scope, "Fake.pdf", "application/pdf", bytes)).toBe("unavailable");
    expect(m.remove).toHaveBeenCalledExactlyOnceWith([path]);
    m.remove.mockClear();
    start()
      .mockRejectedValueOnce(Error("synthetic finalize timeout"))
      .mockResolvedValueOnce({ data: "committed", error: null });
    expect(await putPrivateSupportDocument(scope, "Fake.pdf", "application/pdf", bytes)).toBe("committed");
    expect(m.remove).not.toHaveBeenCalled();
    start()
      .mockRejectedValueOnce(Error("synthetic finalize timeout"))
      .mockRejectedValueOnce(Error("synthetic release timeout"));
    expect(await putPrivateSupportDocument(scope, "Fake.pdf", "application/pdf", bytes)).toBe("unavailable");
    expect(m.remove).not.toHaveBeenCalled();
  });
  it("worker does not delete malformed keys and deduplicates authorized cleanup", async () => {
    const admin = { rpc: m.rpc, storage: { from: m.from } } as unknown as Parameters<
      typeof cleanupExpiredSupportDocuments
    >[0];
    m.rpc
      .mockResolvedValueOnce({ data: ["bad/path"], error: null })
      .mockResolvedValueOnce({ data: [path, path], error: null });
    expect(await cleanupExpiredSupportDocuments(admin)).toBeNull();
    expect(m.remove).not.toHaveBeenCalled();
    expect(await cleanupExpiredSupportDocuments(admin)).toBe(1);
    expect(m.remove).toHaveBeenCalledExactlyOnceWith([path]);
  });
});
