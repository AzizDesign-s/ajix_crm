import { workspaceFavoriteStatus } from "@/features/shell/actions";
import { RecordFavoriteButton } from "./record-favorite-button";
import { RecordCopyActions } from "./record-copy-actions";
export async function WorkspaceRecordFavorite({ kind, id }: { kind: string; id: string }) {
  const status = await workspaceFavoriteStatus(kind, id);
  return status === null ? null : (
    <>
      <RecordFavoriteButton kind={kind} id={id} initial={status} />
      <RecordCopyActions key={id} kind={kind} id={id} />
    </>
  );
}
