// Raster only: do not inline PDF, SVG, HTML, text, or office documents.
export const documentPreviewMaxBytes = 5 * 1024 * 1024;
const types = ["image/png", "image/jpeg", "image/webp"] as const;
type RasterType = (typeof types)[number];

export function workspaceDocumentPreviewType(type: string, size: number): RasterType | null {
  return Number.isSafeInteger(size) && size > 0 && size <= documentPreviewMaxBytes
    ? (types.find((candidate) => candidate === type) ?? null)
    : null;
}

export function workspaceDocumentPreviewSignature(type: RasterType, bytes: Uint8Array) {
  const matches = (offset: number, signature: number[]) => signature.every((value, i) => bytes[offset + i] === value);
  if (type === "image/png") return matches(0, [137, 80, 78, 71, 13, 10, 26, 10]);
  if (type === "image/jpeg") return matches(0, [255, 216, 255]);
  return matches(0, [82, 73, 70, 70]) && matches(8, [87, 69, 66, 80]);
}

export async function readWorkspaceDocumentPreview(body: ReadableStream<Uint8Array>, declaredBytes: number) {
  if (!workspaceDocumentPreviewType("image/png", declaredBytes)) return null;
  const result = new Uint8Array(declaredBytes);
  const reader = body.getReader();
  let used = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) return used === declaredBytes ? result : null;
      if (used + next.value.byteLength > declaredBytes) {
        await reader.cancel().catch(() => null);
        return null;
      }
      result.set(next.value, used);
      used += next.value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}
