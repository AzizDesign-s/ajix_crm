/** Upload validation shared by the browser and the server. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export const ALLOWED_MIME_TYPES: Record<string, string[]> = {
  "application/pdf": ["pdf"],
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/webp": ["webp"],
  "text/csv": ["csv"],
  "text/plain": ["txt"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["pptx"],
};

export function validateUpload(name: string, mime: string, size: number): string | null {
  if (size <= 0) return "The file is empty.";
  if (size > MAX_UPLOAD_BYTES) return "Files must be 20 MB or smaller.";
  const allowed = ALLOWED_MIME_TYPES[mime];
  if (!allowed) return "This file type is not allowed.";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (!allowed.includes(ext)) return "The file extension does not match its type.";
  return null;
}

export function sanitizeFileName(name: string) {
  const base = name
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+/, "");
  return (base || "file").slice(-120);
}

/** Checks magic numbers for binary formats so a renamed executable cannot pass as a PDF/image. */
export function sniffMatches(mime: string, head: Uint8Array): boolean {
  const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  switch (mime) {
    case "application/pdf":
      return starts(0x25, 0x50, 0x44, 0x46);
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47);
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/webp":
      return starts(0x52, 0x49, 0x46, 0x46) && head[8] === 0x57 && head[9] === 0x45;
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
      return starts(0x50, 0x4b, 0x03, 0x04);
    default:
      return !head.slice(0, 512).includes(0);
  }
}
