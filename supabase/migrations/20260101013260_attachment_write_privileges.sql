-- Migration 10540 lists the only attachment columns signed-in people may write, but the project's default table grants
-- stayed in place, so an uploader could repoint a stored file through the API. Keep just the listed columns.
revoke insert,update,delete,truncate on public.attachments from anon,authenticated;
grant insert(organization_id,storage_path,file_name,mime_type,size_bytes,lead_id,contact_id,company_id,deal_id,quotation_id,
  product_id,activity_id,note_id,owner_id),update(deleted_at) on public.attachments to authenticated;
