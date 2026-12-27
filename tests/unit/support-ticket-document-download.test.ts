import { beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), sign: vi.fn(), workspace: vi.fn() }));
vi.mock("@/config/server-env", () => ({ integrations: { serviceRole: true } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: mocked.from } }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocked.rpc }) }));
vi.mock("@/lib/auth/workspace", () => ({ getWorkspace: mocked.workspace }));
import { downloadTicketDocument } from "@/features/support/ticket-document-action";

const organization = "ebac49e3-ae8d-4346-9ac6-6f3d3ebbe51f",
  ticket = "9c48e6f1-5f32-4f10-8228-11bfe0336fad",
  document = "16ca35ee-8308-4b61-9292-1fe27d6ad3c7";
const input = { organization, ticket, document, platform: false };
const path = [organization, ticket, document].join("/");
beforeEach(() => {
  vi.resetAllMocks();
  mocked.workspace.mockResolvedValue({ organization: { id: organization } });
  mocked.from.mockReturnValue({ createSignedUrl: mocked.sign });
  mocked.sign.mockResolvedValue({ data: { signedUrl: "https://example.invalid/synthetic" }, error: null });
});
describe("support document download server boundary", () => {
  it("signs the verified exact path for only 60 seconds and forces download", async () => {
    mocked.rpc.mockResolvedValue({ data: { path, file_name: "Fake.pdf" }, error: null });
    expect(await downloadTicketDocument(input)).toBe("https://example.invalid/synthetic");
    expect(mocked.rpc).toHaveBeenCalledWith("authorize_support_ticket_document", {
      p_org: organization,
      p_ticket: ticket,
      p_document: document,
      p_platform: false,
    });
    expect(mocked.from).toHaveBeenCalledWith("support-documents");
    expect(mocked.sign).toHaveBeenCalledWith(path, 60, { download: "Fake.pdf" });
  });
  it("does not invoke privileged signing after denied permission or unrelated path", async () => {
    mocked.rpc
      .mockResolvedValueOnce({ data: null, error: { code: "42501" } })
      .mockResolvedValueOnce({ data: { path: "other/path", file_name: "Fake.pdf" }, error: null });
    expect(await downloadTicketDocument(input)).toBeNull();
    expect(await downloadTicketDocument(input)).toBeNull();
    expect(mocked.from).not.toHaveBeenCalled();
  });
  it("does not query a customer document in a different selected workspace", async () => {
    mocked.workspace.mockResolvedValue({ organization: { id: ticket } });
    expect(await downloadTicketDocument(input)).toBeNull();
    expect(mocked.rpc).not.toHaveBeenCalled();
  });
});
