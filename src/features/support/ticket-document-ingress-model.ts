import { z } from "zod";
import { sanitizeFileName, sniffMatches, validateUpload } from "@/lib/files";

export const supportUploadLimit = 3 * 1024 * 1024;
export const supportUploadMimes = ["application/pdf", "image/png", "image/jpeg", "image/webp"] as const;
const MIME = z.enum(supportUploadMimes);
export const privateSupportPath = z
  .string()
  .regex(
    /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/){2}[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  );
export const uploadScope = z
  .object({
    organization: z.uuid(),
    ticket: z.uuid(),
    platform: z.boolean(),
    visibility: z.enum(["public", "internal"]),
  })
  .refine((v) => v.platform || v.visibility === "public");

export function prepareSupportUpload(fileName: string, mime: string, bytes: Uint8Array) {
  if (
    bytes.length < 5 ||
    bytes.length > supportUploadLimit ||
    !MIME.safeParse(mime).success ||
    fileName.length > 250 ||
    Array.from(fileName).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 || c === "/" || c === "\\")
  )
    return null;
  const name = sanitizeFileName(fileName);
  if (validateUpload(name, mime, bytes.length) || !sniffMatches(mime, bytes)) return null;
  // Require the fuller binary signatures rather than prefix checks alone.
  if (mime === "application/pdf" && bytes[4] !== 0x2d) return null;
  if (mime === "image/png" && [13, 10, 26, 10].some((n, i) => bytes[4 + i] !== n)) return null;
  if (mime === "image/webp" && (bytes[10] !== 0x42 || bytes[11] !== 0x50)) return null;
  return { name, mime, size: bytes.length };
}

export async function readBoundedSupportBody(stream: ReadableStream<Uint8Array> | null) {
  if (!stream) return null;
  const reader = stream.getReader();
  let size = 0;
  const parts: Uint8Array[] = [];
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > supportUploadLimit) {
        await reader.cancel();
        return null;
      }
      parts.push(result.value);
    }
    const out = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.byteLength;
    }
    return out;
  } finally {
    reader.releaseLock();
  }
}
