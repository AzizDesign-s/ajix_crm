import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import {
  defaultFormats,
  formatCookie,
  mergeFormats,
  parseFormats,
  readFormatsFrom,
  workspaceFormats,
  type FormatPreferences,
} from "./format-preferences";

// React's cache gives each request its own holder, so one person's style never reaches another request.
const holder = cache((): { value: FormatPreferences } => ({ value: defaultFormats }));
readFormatsFrom(() => holder().value);

export const personalFormats = async () => parseFormats((await cookies()).get(formatCookie)?.value);

export async function loadRequestFormats(settings?: Record<string, unknown> | null) {
  const value = mergeFormats(await personalFormats(), workspaceFormats(settings));
  holder().value = value;
  return value;
}
