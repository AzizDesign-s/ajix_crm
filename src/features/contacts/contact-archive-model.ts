import { z } from "zod";
export type ArchiveDirectory = "contacts" | "companies" | "leads";
export function archiveDirectoryEntity(directory: ArchiveDirectory) {
  return directory === "contacts" ? "contact" : directory === "companies" ? "company" : "lead";
}
export function archiveDirectoryLocale(directory: ArchiveDirectory) {
  return directory === "contacts" ? "contactArchive" : directory === "companies" ? "companyArchive" : "leadArchive";
}
export const archiveRevision = z.iso.datetime({ offset: true });
export const archiveBlock = z.enum(["owner", "parent", "source", "access", "duplicate", "converted", "status"]);
export const contactArchiveState = z.object({
  archived_at: archiveRevision.nullable(),
  revision: archiveRevision,
  can_change: z.boolean(),
  blocked: archiveBlock.nullable(),
});
export type ContactArchiveState = z.infer<typeof contactArchiveState>;
