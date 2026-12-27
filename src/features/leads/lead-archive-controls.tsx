"use client";
import { DirectoryArchiveButton } from "@/features/contacts/contact-archive-controls";
export function RestoreArchivedLeadButton({
  organizationId,
  id,
  revision,
}: {
  organizationId: string;
  id: string;
  revision: string;
}) {
  return (
    <DirectoryArchiveButton directory="leads" organizationId={organizationId} id={id} revision={revision} archived />
  );
}
