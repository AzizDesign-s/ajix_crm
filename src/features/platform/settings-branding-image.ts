import sharp from "sharp";
import { LOGO_FILE_LIMIT, LOGO_LIMIT } from "./settings-branding-model";

const supported = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpeg"],
  ["image/webp", "webp"],
]);
export async function preparePlatformLogo(file: File): Promise<string> {
  const expected = supported.get(file.type);
  if (!expected || !file.size || file.size > LOGO_FILE_LIMIT) throw new Error("unsupported_logo");
  const input = await file.arrayBuffer();
  const image = sharp(input, { limitInputPixels: 4_194_304, failOn: "warning" });
  const metadata = await image.metadata();
  if (
    metadata.format !== expected ||
    !metadata.width ||
    !metadata.height ||
    (metadata.pages ?? 1) > 1 ||
    metadata.width > 2048 ||
    metadata.height > 2048
  ) {
    throw new Error("unsupported_logo");
  }
  const out = await image
    .rotate()
    .resize(256, 256, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 86 })
    .toBuffer();
  if (out.length > LOGO_LIMIT) throw new Error("oversized_logo");
  return out.toString("base64");
}
