import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { mapMetaFieldData, parseMetaLeadPayload, safeEqual, verifyMetaSignature } from "@/lib/security/webhook";
import { sanitizeFileName, sniffMatches, validateUpload } from "@/lib/files";
import { escapeSearch, parseListParams } from "@/lib/list-params";

describe("token encryption", () => {
  it("round-trips and detects tampering", () => {
    const key = randomBytes(32);
    const payload = encryptSecret("page-token", key);
    expect(payload.startsWith("v1.")).toBe(true);
    expect(decryptSecret(payload, key)).toBe("page-token");
    const parts = payload.split(".");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decryptSecret(parts.join("."), key)).toThrow();
    expect(() => decryptSecret(payload, randomBytes(32))).toThrow();
  });
});

describe("Meta webhooks", () => {
  const body = JSON.stringify({
    object: "page",
    entry: [{ id: "111", changes: [{ field: "leadgen", value: { leadgen_id: 999, page_id: "111", form_id: "222" } }] }],
  });
  it("verifies X-Hub-Signature-256", () => {
    const sig = `sha256=${createHmac("sha256", "secret").update(body).digest("hex")}`;
    expect(verifyMetaSignature(body, sig, "secret")).toBe(true);
    expect(verifyMetaSignature(body, sig, "other")).toBe(false);
    expect(verifyMetaSignature(body + " ", sig, "secret")).toBe(false);
    expect(verifyMetaSignature(body, null, "secret")).toBe(false);
  });
  it("parses leadgen changes and maps field data", () => {
    expect(parseMetaLeadPayload(JSON.parse(body))).toEqual([
      expect.objectContaining({ leadgenId: "999", pageId: "111", formId: "222" }),
    ]);
    expect(parseMetaLeadPayload({ object: "user" })).toEqual([]);
    const m = mapMetaFieldData([
      { name: "full_name", values: ["Omar Haddad"] },
      { name: "phone_number", values: ["+971500000000"] },
      { name: "budget", values: ["50k"] },
    ]);
    expect(m).toMatchObject({
      first_name: "Omar",
      last_name: "Haddad",
      phone: "+971500000000",
      extra: { budget: "50k" },
    });
  });
  it("compares secrets safely", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual(null, "abc")).toBe(false);
  });
});

describe("uploads", () => {
  it("rejects mismatched types and renamed executables", () => {
    expect(validateUpload("a.pdf", "application/pdf", 10)).toBeNull();
    expect(validateUpload("a.exe", "application/pdf", 10)).not.toBeNull();
    expect(validateUpload("a.pdf", "application/x-msdownload", 10)).not.toBeNull();
    expect(sniffMatches("application/pdf", new Uint8Array([0x4d, 0x5a, 0, 0]))).toBe(false);
    expect(sniffMatches("application/pdf", new TextEncoder().encode("%PDF-1.7"))).toBe(true);
    expect(sanitizeFileName("../../etc/passwd")).not.toContain("/");
  });
});

describe("list params", () => {
  it("allow-lists sort and filters", () => {
    const p = parseListParams(
      { sort: "password;drop", dir: "sideways", page: "-5", status: "open'or 1=1" },
      { sortable: ["created_at"], defaultSort: "created_at", filters: ["status"] },
    );
    expect(p).toMatchObject({ sort: "created_at", direction: "desc", page: 1, filters: {} });
  });
  it("escapes PostgREST search syntax", () => {
    expect(escapeSearch("50%_off,(x)")).toBe("50\\%\\_off  x ");
  });
});
