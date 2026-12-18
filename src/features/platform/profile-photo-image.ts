import sharp from "sharp";
import {
  inputPhotoError,
  PROFILE_PHOTO_MAX_EDGE,
  PROFILE_PHOTO_OUTPUT_BYTES,
  type PhotoInputError,
} from "./profile-photo-model";

const formats = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpeg"],
  ["image/webp", "webp"],
]);

export class ProfilePhotoInputError extends Error {
  constructor(public code: PhotoInputError) {
    super(code);
  }
}

export async function prepareProfilePhoto(file: File) {
  const inputError = inputPhotoError(file);
  if (inputError) throw new ProfilePhotoInputError(inputError);
  try {
    const input = await file.arrayBuffer();
    const image = sharp(input, { limitInputPixels: PROFILE_PHOTO_MAX_EDGE ** 2, failOn: "warning" });
    const { format, width, height, pages = 1 } = await image.metadata();
    if (!format || !["png", "jpeg", "webp"].includes(format) || (file.type && format !== formats.get(file.type))) {
      throw new ProfilePhotoInputError("profile_photo_type");
    }
    if (!width || !height || width > PROFILE_PHOTO_MAX_EDGE || height > PROFILE_PHOTO_MAX_EDGE || pages !== 1) {
      throw new ProfilePhotoInputError("profile_photo_pixels");
    }
    const output = await image.rotate().resize(192, 192, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
    if (output.length > PROFILE_PHOTO_OUTPUT_BYTES) throw new ProfilePhotoInputError("profile_photo_invalid");
    return output;
  } catch (error) {
    if (error instanceof ProfilePhotoInputError) throw error;
    if (error instanceof Error && /pixel limit/i.test(error.message)) {
      throw new ProfilePhotoInputError("profile_photo_pixels");
    }
    throw new ProfilePhotoInputError("profile_photo_invalid");
  }
}
